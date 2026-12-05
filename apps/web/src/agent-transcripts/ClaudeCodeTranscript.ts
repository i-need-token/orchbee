import { z } from 'zod';

import type {
	AgentConversation,
	ConversationFileChange,
	ConversationImage,
	ConversationItem,
	ConversationNotice,
	ConversationPlanEntry,
	ConversationText,
	ConversationToolAction,
	ConversationToolStatus,
	ConversationUnrecognized,
	ConversationUserMessage,
} from '../agent-conversation-model';
import {
	ConversationAssembler,
	type DraftSeparator,
	type DraftToolStep,
	type DraftTurn,
} from './ConversationAssembler';
import type { JsonlLine } from './jsonl-lines';
import {
	createdText,
	encodeContentToken,
	inlineText,
	patchText,
	plainText,
	replacementText,
} from './transcript-content';
import {
	firstLine,
	lineCount,
	lineText,
	recordTime,
	settleUnresolvedSteps,
	taggedText,
	TEXT_LIMITS,
	type TranscriptContext,
	type TranscriptReader,
} from './transcript-reader';

/** Records that keep Claude Code's own accounts, which name the record type first and show nothing. */
const BOOKKEEPING: ReadonlySet<string> = new Set([
	'api-request',
	'api-request-blob',
	'api-request-route',
	'api-request-shape',
	'atis-latch',
	'cost-state',
	'data-flow-incomplete',
	'data-flow-records',
	'derived-from',
	'file-history-delta',
	'file-history-snapshot',
	'fork-context-ref',
	'frame-link',
	'last-prompt',
	'mode',
	'permission-mode',
	'queue-operation',
	'session-owner',
	'tools-used',
]);

/** Attachments that carry context for the model rather than anything the person saw. */
const HIDDEN_ATTACHMENTS: ReadonlySet<string> = new Set([
	'agent_listing_delta',
	'auto_mode',
	'command_permissions',
	'compact_file_reference',
	'credential_org',
	'critical_system_reminder',
	'date',
	'deferred_tools_delta',
	'deferred_tools_record',
	'edited_text_file',
	'environment',
	'file',
	'hook_additional_context',
	'instructions',
	'invoked_skills',
	'mcp_instructions_delta',
	'model',
	'nested_memory',
	'plan_mode_exit',
	'prompt_snapshot',
	'read_truncation_notice',
	'remote_session_change',
	'session_context',
	'silent_turn_reminder',
	'skill_listing',
	'task_status',
	'thinking_drop',
	'total_tokens_reminder',
]);

const ACTIONS: ReadonlyMap<string, ConversationToolAction> = new Map([
	['Agent', 'subagent'],
	['Bash', 'run'],
	['Edit', 'edit'],
	['ExitPlanMode', 'plan'],
	['Glob', 'search'],
	['Grep', 'search'],
	['ListAgents', 'subagent'],
	['MultiEdit', 'edit'],
	['NotebookEdit', 'edit'],
	['PowerShell', 'run'],
	['Read', 'read'],
	['SendMessage', 'subagent'],
	['Task', 'subagent'],
	['TaskCreate', 'plan'],
	['TaskGet', 'plan'],
	['TaskList', 'plan'],
	['TaskUpdate', 'plan'],
	['TodoWrite', 'plan'],
	['WebFetch', 'web'],
	['WebSearch', 'web'],
	['Write', 'edit'],
]);

const PLAN_STATUSES: ReadonlyMap<string, ConversationPlanEntry['status']> = new Map([
	['completed', 'completed'],
	['in_progress', 'in-progress'],
]);

const TRIGGERS: ReadonlyMap<string, 'automatic' | 'manual'> = new Map([
	['auto', 'automatic'],
	['manual', 'manual'],
]);

const REJECTED = "The user doesn't want to proceed with this tool use";
const INTERRUPTED = '[Request interrupted by user';

const optionalString = z.string().optional().catch(undefined);
const optionalNumber = z.number().optional().catch(undefined);
const optionalBoolean = z.boolean().optional().catch(undefined);
const optionalLink = z.string().nullable().optional().catch(undefined);

const claudeRecord = z.object({
	aiTitle: optionalString,
	attachment: z.unknown().optional(),
	compactMetadata: z
		.object({ postTokens: optionalNumber, preTokens: optionalNumber, trigger: optionalString })
		.optional()
		.catch(undefined),
	content: z.unknown().optional(),
	customTitle: optionalString,
	cwd: optionalString,
	durationMs: optionalNumber,
	isApiErrorMessage: optionalBoolean,
	isCompactSummary: optionalBoolean,
	isMeta: optionalBoolean,
	isSidechain: optionalBoolean,
	logicalParentUuid: optionalLink,
	message: z.unknown().optional(),
	origin: z.object({ kind: z.string() }).optional().catch(undefined),
	parentUuid: optionalLink,
	permissionDecision: z.object({ decision: optionalString }).optional().catch(undefined),
	sessionId: optionalString,
	subtype: optionalString,
	summary: optionalString,
	thinkingDurationMs: optionalNumber,
	timestamp: optionalString,
	toolUseResult: z.unknown().optional(),
	type: z.string(),
	uuid: optionalString,
});

type ClaudeRecordValue = z.infer<typeof claudeRecord>;

const userMessage = z.object({ content: z.union([z.string(), z.array(z.unknown())]) });
const assistantMessage = z.object({
	content: z.array(z.unknown()).catch([]),
	id: optionalString,
	stop_reason: z.string().nullable().optional().catch(undefined),
});
const typedBlock = z.object({ type: z.string() });
const textBlock = z.object({ text: z.string(), type: z.literal('text') });
const thinkingBlock = z.object({ thinking: z.string(), type: z.literal('thinking') });
const toolUseBlock = z.object({
	id: z.string(),
	input: z.unknown().optional(),
	name: z.string(),
	type: z.literal('tool_use'),
});
const toolResultBlock = z.object({
	content: z.unknown().optional(),
	is_error: optionalBoolean,
	tool_use_id: z.string(),
	type: z.literal('tool_result'),
});
const imageBlock = z.object({
	source: z.object({ media_type: z.string() }),
	type: z.literal('image'),
});
const attachmentValue = z.object({
	commandMode: optionalString,
	content: z.unknown().optional(),
	hookName: optionalString,
	prompt: z.unknown().optional(),
	type: z.string(),
});

const toolInput = z.object({
	command: optionalString,
	content: optionalString,
	description: optionalString,
	file_path: optionalString,
	message: optionalString,
	new_string: optionalString,
	notebook_path: optionalString,
	old_string: optionalString,
	path: optionalString,
	pattern: optionalString,
	prompt: optionalString,
	query: optionalString,
	skill: optionalString,
	subagent_type: optionalString,
	summary: optionalString,
	to: optionalString,
	todos: z
		.array(z.object({ content: z.string(), status: z.string() }))
		.optional()
		.catch(undefined),
	url: optionalString,
});

type ToolInput = z.infer<typeof toolInput>;

const hunkLines = z.array(z.object({ lines: z.array(z.string()) }));
const commandResult = z.object({ backgroundTaskId: optionalString, interrupted: optionalBoolean });
const fileResult = z.object({
	content: optionalString,
	filePath: optionalString,
	structuredPatch: z.unknown().optional(),
	type: optionalString,
});
const searchResult = z.object({ numFiles: optionalNumber, numLines: optionalNumber });
const agentResult = z.object({
	agentId: optionalString,
	status: optionalString,
	totalDurationMs: optionalNumber,
});

/** What a record adds to the conversation, kept until the conversation's branches are known. */
type ClaudeEvent =
	| { readonly kind: 'compact-summary'; readonly id: string; readonly text: ConversationText }
	| { readonly kind: 'interrupt' }
	| { readonly kind: 'item'; readonly item: ConversationItem }
	| { readonly kind: 'prompt'; readonly id: string; readonly message: ConversationUserMessage }
	| { readonly kind: 'separator'; readonly separator: DraftSeparator }
	| { readonly kind: 'stop' }
	| { readonly kind: 'turn-end'; readonly durationMs: number | null }
	| { readonly kind: 'unrecognized'; readonly record: ConversationUnrecognized };

/** A record as the conversation's branches need it, with what it adds. */
interface ClaudeRecord {
	readonly events: readonly ClaudeEvent[];
	/** Whether a person wrote it, which tells a rewound branch from a step's side records. */
	readonly human: boolean;
	readonly logical: string | null;
	/** The message an assistant record is part of; null for any other. */
	readonly messageId: string | null;
	readonly parent: string | null;
	readonly side: boolean;
	/** Whether it is a user or assistant record, which the conversation's last one is. */
	readonly spoken: boolean;
	readonly time: number | null;
	readonly uuid: string | null;
}

const NO_EVENTS: readonly ClaudeEvent[] = [];

/** What a person's text in a user record is to the conversation. */
type UserText =
	| { readonly kind: 'hidden' }
	| { readonly kind: 'interrupt' }
	| { readonly kind: 'notice'; readonly text: string; readonly topic: ConversationNotice['topic'] }
	| { readonly kind: 'prompt'; readonly text: string; readonly via: 'command' | 'typed' };

const ORIGIN_TOPICS: ReadonlyMap<string, ConversationNotice['topic']> = new Map([
	['auto-continuation', 'system'],
	['peer', 'message'],
	['task-notification', 'task'],
]);

function userText(text: string, origin: string | undefined): UserText {
	if (text.startsWith(INTERRUPTED)) return { kind: 'interrupt' };
	if (origin !== undefined && origin !== 'human') {
		const topic = ORIGIN_TOPICS.get(origin) ?? 'system';
		const summary = topic === 'task' ? taggedText(text, 'summary') : null;
		return { kind: 'notice', text: summary ?? text, topic };
	}
	const command = taggedText(text, 'command-name');
	if (command !== null) {
		const args = taggedText(text, 'command-args') ?? '';
		return { kind: 'prompt', text: `${command} ${args}`.trim(), via: 'command' };
	}
	const shell = taggedText(text, 'bash-input');
	if (shell !== null) return { kind: 'prompt', text: `! ${shell}`, via: 'command' };
	const output = [
		taggedText(text, 'local-command-stdout'),
		taggedText(text, 'local-command-stderr'),
		taggedText(text, 'bash-stdout'),
		taggedText(text, 'bash-stderr'),
	].filter((part): part is string => part !== null && part !== '');
	if (output.length > 0) return { kind: 'notice', text: output.join('\n'), topic: 'command' };
	if (text.includes('<local-command-stdout>') || text.includes('<bash-stdout>')) {
		return { kind: 'hidden' };
	}
	if (text.startsWith('<local-command-caveat>') || text.startsWith('Caveat: ')) {
		return { kind: 'hidden' };
	}
	return { kind: 'prompt', text, via: 'typed' };
}

function hunkCounts(value: unknown): { readonly added: number; readonly removed: number } | null {
	const hunks = hunkLines.safeParse(value);
	if (!hunks.success) return null;
	let added = 0;
	let removed = 0;
	for (const hunk of hunks.data) {
		for (const line of hunk.lines) {
			if (line.startsWith('+')) added += 1;
			else if (line.startsWith('-')) removed += 1;
		}
	}
	return { added, removed };
}

function toolAction(name: string): ConversationToolAction {
	if (name.startsWith('mcp__')) return 'mcp';
	return ACTIONS.get(name) ?? 'other';
}

function toolSubject(input: ToolInput): string | null {
	const subject =
		input.file_path ??
		input.notebook_path ??
		(input.command === undefined ? undefined : firstLine(input.command)) ??
		input.pattern ??
		input.query ??
		input.url ??
		input.description ??
		input.skill ??
		input.to ??
		input.path ??
		(input.prompt === undefined ? undefined : firstLine(input.prompt));
	return subject === undefined || subject === '' ? null : subject;
}

/**
 * Claude Code's transcript of one session: its records chain by `parentUuid`, and the chain from the
 * last message back is the conversation. Branches the person rewound past show as rewinds where they
 * start; records of a step's side, such as a parallel call's result, show where they are.
 */
export class ClaudeCodeTranscript implements TranscriptReader {
	readonly #context: TranscriptContext;
	readonly #records: ClaudeRecord[] = [];
	readonly #resolved = new Set<ConversationItem>();
	readonly #seen = new Set<string>();
	readonly #steps = new Map<string, DraftToolStep>();
	readonly #stepTimes = new Map<DraftToolStep, number>();
	#aiTitle: string | null = null;
	#customTitle: string | null = null;
	#id: string | null = null;
	#summaryTitle: string | null = null;
	#workspace: string | null = null;

	constructor(context: TranscriptContext) {
		this.#context = context;
	}

	read(line: JsonlLine): void {
		const named = /^\{"type":"([^"]+)"/u.exec(line.text.slice(0, 64));
		if (named !== null && BOOKKEEPING.has(named[1] ?? '')) return;
		let value: unknown;
		try {
			value = JSON.parse(line.text);
		} catch {
			this.#keep(null, [this.#unrecognized(line, 'invalid-line', 'line')]);
			return;
		}
		const parsed = claudeRecord.safeParse(value);
		if (!parsed.success) {
			this.#keep(null, [this.#unrecognized(line, 'record', 'record')]);
			return;
		}
		const record = parsed.data;
		if (record.uuid !== undefined) {
			if (this.#seen.has(record.uuid)) return;
			this.#seen.add(record.uuid);
		}
		this.#id ??= record.sessionId ?? null;
		this.#workspace ??= record.cwd ?? null;
		const events: ClaudeEvent[] = [];
		let human = false;
		let messageId: string | null = null;
		switch (record.type) {
			case 'assistant':
				messageId = this.#assistant(record, line, events);
				break;
			case 'attachment':
				this.#attachment(record, line, events);
				break;
			case 'system':
				this.#system(record, line, events);
				break;
			case 'user':
				human = this.#user(record, line, events);
				break;
			case 'ai-title':
				this.#aiTitle = record.aiTitle ?? this.#aiTitle;
				break;
			case 'custom-title':
				this.#customTitle = record.customTitle ?? this.#customTitle;
				break;
			case 'summary':
				this.#summaryTitle = record.summary ?? this.#summaryTitle;
				break;
			default:
				events.push(this.#unrecognized(line, record.type, 'record'));
		}
		this.#keep(record, events, human, messageId);
	}

	finish(): AgentConversation {
		const main = new ConversationAssembler();
		const stopped = new Set<DraftTurn>();
		const branches = this.#context.partial ? null : this.#branches();
		const rewinds = new Map<number, ConversationAssembler>();
		const rewindSeparators: { separator: DraftSeparator; assembler: ConversationAssembler }[] = [];
		this.#records.forEach((record, index) => {
			let assembler = main;
			const root = branches?.rewound[index] ?? -1;
			if (root >= 0) {
				const found = rewinds.get(root);
				if (found === undefined) {
					assembler = new ConversationAssembler();
					rewinds.set(root, assembler);
					const separator: DraftSeparator = {
						compaction: null,
						id: `r${String(index)}`,
						kind: 'separator',
						separator: 'rewind',
						time: record.time,
						turns: [],
					};
					main.separate(separator);
					rewindSeparators.push({ assembler, separator });
				} else {
					assembler = found;
				}
			}
			for (const event of record.events) this.#apply(assembler, event, record, stopped);
		});
		const settle = (turn: DraftTurn, last: boolean): void => {
			const lastItem = turn.items.at(-1);
			if (turn.ending === 'unfinished') {
				if (lastItem?.kind === 'error') turn.ending = 'failed';
				else if (stopped.has(turn)) turn.ending = 'completed';
				else if (!last) turn.ending = 'interrupted';
			} else if (turn.ending === 'completed' && lastItem?.kind === 'error') {
				turn.ending = 'failed';
			}
			settleUnresolvedSteps(turn, this.#resolved);
		};
		for (const { assembler, separator } of rewindSeparators) {
			separator.turns = assembler
				.finish((turn) => settle(turn, false))
				.filter((entry) => entry.kind === 'turn');
		}
		const entries = main.finish(settle);
		return {
			entries,
			id: this.#id ?? this.#context.id ?? 'claude-code',
			source: 'claude-code',
			title: this.#customTitle ?? this.#aiTitle ?? this.#summaryTitle ?? this.#context.title,
			truncatedStart: this.#context.partial,
			workspace: this.#workspace ?? this.#context.workspace,
		};
	}

	#keep(
		record: ClaudeRecordValue | null,
		events: readonly ClaudeEvent[],
		human = false,
		messageId: string | null = null,
	): void {
		const uuid = record?.uuid ?? null;
		if (uuid === null && events.length === 0) return;
		this.#records.push({
			events: events.length === 0 ? NO_EVENTS : events,
			human,
			logical: record?.logicalParentUuid ?? null,
			messageId,
			parent: record?.parentUuid ?? null,
			side: record?.isSidechain === true,
			spoken: record?.type === 'user' || record?.type === 'assistant',
			time: recordTime(record?.timestamp),
			uuid,
		});
	}

	#unrecognized(
		line: JsonlLine,
		typeName: string,
		mode: 'line' | 'record',
	): { readonly kind: 'unrecognized'; readonly record: ConversationUnrecognized } {
		return {
			kind: 'unrecognized',
			record: {
				id: `u${String(line.start)}`,
				record: { token: encodeContentToken({ end: line.end, mode, path: [], start: line.start }) },
				typeName,
			},
		};
	}

	/**
	 * Which records belong to a branch the person rewound past, by the index of the branch's first
	 * record; -1 for a record of the conversation or of a step's side.
	 */
	#branches(): { readonly rewound: readonly number[] } {
		const records = this.#records;
		const indexOf = new Map<string, number>();
		records.forEach((record, index) => {
			if (record.uuid !== null) indexOf.set(record.uuid, index);
		});
		// A subagent's own transcript has only side records, which are its conversation.
		const sideOnly = !records.some((record) => record.spoken && !record.side);
		const isSide = (record: ClaudeRecord): boolean => record.side && !sideOnly;
		let leaf = -1;
		for (let index = records.length - 1; index >= 0; index -= 1) {
			const record = records[index];
			if (record !== undefined && record.spoken && !isSide(record)) {
				leaf = index;
				break;
			}
		}
		const onMain = new Uint8Array(records.length);
		for (let current = leaf; current >= 0 && onMain[current] === 0;) {
			onMain[current] = 1;
			const record = records[current];
			if (record === undefined) break;
			let next = record.parent === null ? undefined : indexOf.get(record.parent);
			if (next === undefined && record.logical !== null) {
				const logical = indexOf.get(record.logical);
				if (logical !== undefined && logical < current && onMain[logical] === 0) next = logical;
				else {
					for (let earlier = current - 1; earlier >= 0; earlier -= 1) {
						const candidate = records[earlier];
						if (candidate?.spoken === true && !isSide(candidate) && onMain[earlier] === 0) {
							next = earlier;
							break;
						}
					}
				}
			}
			current = next ?? -1;
		}
		const mainMessages = new Set<string>();
		records.forEach((record, index) => {
			if (onMain[index] === 1 && record.messageId !== null) mainMessages.add(record.messageId);
		});
		// Each record off the conversation belongs to the branch whose first record hangs off it.
		const rootOf = new Int32Array(records.length).fill(-2);
		const findRoot = (start: number): number => {
			const path: number[] = [];
			let current = start;
			let root = -1;
			for (;;) {
				const known = rootOf[current] ?? -1;
				if (known !== -2) {
					root = known;
					break;
				}
				path.push(current);
				const record = records[current];
				const link = record?.parent ?? record?.logical ?? null;
				const parent = link === null ? undefined : indexOf.get(link);
				if (parent === undefined) break;
				if (onMain[parent] === 1) {
					root = current;
					break;
				}
				current = parent;
			}
			for (const index of path) rootOf[index] = root;
			return root;
		};
		const rewoundRoots = new Set<number>();
		const roots = records.map((record, index) => {
			if (onMain[index] === 1 || record.uuid === null) return -1;
			const root = findRoot(index);
			const independent =
				record.human || (record.messageId !== null && !mainMessages.has(record.messageId));
			if (root >= 0 && independent) rewoundRoots.add(root);
			return root;
		});
		const firstOf = new Map<number, number>();
		const rewound = roots.map((root, index) => {
			if (root < 0 || !rewoundRoots.has(root)) return -1;
			const first = firstOf.get(root);
			if (first !== undefined) return first;
			firstOf.set(root, index);
			return index;
		});
		return { rewound };
	}

	#apply(
		assembler: ConversationAssembler,
		event: ClaudeEvent,
		record: ClaudeRecord,
		stopped: Set<DraftTurn>,
	): void {
		switch (event.kind) {
			case 'compact-summary': {
				const compaction = assembler.lastSeparator?.compaction;
				if (compaction === undefined || compaction === null || compaction.summary !== null) {
					assembler.add({
						id: event.id,
						kind: 'notice',
						text: event.text,
						time: record.time,
						topic: 'recap',
					});
				} else {
					compaction.summary = event.text;
				}
				return;
			}
			case 'interrupt': {
				const turn = assembler.turn;
				if (turn === null) return;
				turn.ending = 'interrupted';
				turn.closed = true;
				return;
			}
			case 'item':
				assembler.add(event.item);
				return;
			case 'prompt':
				assembler.start(`t${event.id}`, event.message, record.time);
				return;
			case 'separator':
				assembler.separate(event.separator);
				return;
			case 'stop': {
				const turn = assembler.turn;
				if (turn !== null) stopped.add(turn);
				return;
			}
			case 'turn-end': {
				const turn = assembler.turn;
				if (turn === null) return;
				if (turn.ending === 'unfinished') turn.ending = 'completed';
				if (event.durationMs !== null) turn.durationMs = event.durationMs;
				turn.closed = true;
				return;
			}
			case 'unrecognized':
				assembler.unrecognized(event.record, record.time);
				return;
		}
	}

	/** Reads a user record; answers whether a person wrote it. */
	#user(record: ClaudeRecordValue, line: JsonlLine, events: ClaudeEvent[]): boolean {
		if (record.isMeta === true) return false;
		const message = userMessage.safeParse(record.message);
		if (!message.success) {
			events.push(this.#unrecognized(line, 'user', 'record'));
			return false;
		}
		const { content } = message.data;
		if (record.isCompactSummary === true) {
			const summary = plainText(content);
			events.push({
				id: String(line.start),
				kind: 'compact-summary',
				text: lineText(line, summary, ['message', 'content'], 'text', TEXT_LIMITS.summary),
			});
			return false;
		}
		const time = recordTime(record.timestamp);
		if (Array.isArray(content)) {
			let results = 0;
			content.forEach((block, index) => {
				const result = toolResultBlock.safeParse(block);
				if (!result.success) return;
				results += 1;
				this.#toolResult(result.data, index, record, line, time);
			});
			if (results > 0) return false;
		}
		const texts: string[] = [];
		const images: ConversationImage[] = [];
		if (typeof content === 'string') texts.push(content);
		else {
			content.forEach((block, index) => {
				const text = textBlock.safeParse(block);
				if (text.success) {
					texts.push(text.data.text);
					return;
				}
				const image = imageBlock.safeParse(block);
				if (!image.success) return;
				const path = ['message', 'content', index];
				images.push({
					kind: 'content',
					mediaType: image.data.source.media_type,
					reference: {
						token: encodeContentToken({ end: line.end, mode: 'image', path, start: line.start }),
					},
				});
			});
		}
		const joined = texts.join('\n');
		const origin = record.origin?.kind;
		const classified = userText(joined, origin);
		const id = String(line.start);
		switch (classified.kind) {
			case 'hidden':
				return false;
			case 'interrupt':
				events.push({ kind: 'interrupt' });
				return false;
			case 'notice':
				events.push({
					item: {
						id,
						kind: 'notice',
						text: this.#ownText(line, classified.text, joined, TEXT_LIMITS.notice),
						time,
						topic: classified.topic,
					},
					kind: 'item',
				});
				return false;
			case 'prompt': {
				const text =
					classified.via === 'command'
						? inlineText(classified.text)
						: lineText(line, joined, ['message', 'content'], 'text', TEXT_LIMITS.prompt);
				events.push({
					id,
					kind: 'prompt',
					message: { id, images, kind: 'user-message', text, time, via: classified.via },
				});
				return origin === undefined || origin === 'human';
			}
		}
	}

	/**
	 * Text that a reader took out of the record's own text, held whole while short and otherwise read
	 * as the record has it.
	 */
	#ownText(
		line: JsonlLine,
		text: string,
		recorded: string,
		limits: { readonly head: number; readonly inline: number },
	): ConversationText {
		if (text.length <= limits.inline) return inlineText(text);
		return lineText(line, recorded, ['message', 'content'], 'text', limits);
	}

	/** Reads an assistant record; answers the id of the message it is part of. */
	#assistant(record: ClaudeRecordValue, line: JsonlLine, events: ClaudeEvent[]): string | null {
		const message = assistantMessage.safeParse(record.message);
		if (!message.success) {
			events.push(this.#unrecognized(line, 'assistant', 'record'));
			return null;
		}
		const time = recordTime(record.timestamp);
		message.data.content.forEach((block, index) => {
			const id = `${String(line.start)}.${String(index)}`;
			const path = ['message', 'content', index];
			const thinking = thinkingBlock.safeParse(block);
			if (thinking.success) {
				const text = thinking.data.thinking;
				events.push({
					item: {
						durationMs: record.thinkingDurationMs ?? null,
						id,
						kind: 'thinking',
						text:
							text.trim() === ''
								? null
								: lineText(line, text, [...path, 'thinking'], 'text', TEXT_LIMITS.thinking),
						time,
					},
					kind: 'item',
				});
				return;
			}
			const text = textBlock.safeParse(block);
			if (text.success) {
				if (text.data.text.trim() === '') return;
				const shown = lineText(line, text.data.text, [...path, 'text'], 'text', TEXT_LIMITS.reply);
				events.push({
					item:
						record.isApiErrorMessage === true
							? { id, kind: 'error', text: shown, time }
							: { id, kind: 'assistant-message', role: null, text: shown, time },
					kind: 'item',
				});
				return;
			}
			const toolUse = toolUseBlock.safeParse(block);
			if (toolUse.success) {
				const step = this.#toolUse(toolUse.data, line, [...path, 'input'], id, time);
				if (step !== null) events.push({ item: step, kind: 'item' });
				return;
			}
			const typed = typedBlock.safeParse(block);
			if (typed.success && typed.data.type === 'redacted_thinking') {
				events.push({
					item: { durationMs: null, id, kind: 'thinking', text: null, time },
					kind: 'item',
				});
				return;
			}
			events.push({
				kind: 'unrecognized',
				record: {
					id: `u${id}`,
					record: {
						token: encodeContentToken({ end: line.end, mode: 'json', path, start: line.start }),
					},
					typeName: `assistant/${typed.success ? typed.data.type : 'block'}`,
				},
			});
		});
		if (message.data.stop_reason === 'end_turn') events.push({ kind: 'stop' });
		return message.data.id ?? null;
	}

	#toolUse(
		block: z.infer<typeof toolUseBlock>,
		line: JsonlLine,
		inputPath: readonly (number | string)[],
		id: string,
		time: number | null,
	): DraftToolStep | null {
		if (this.#steps.has(block.id)) return null;
		const parsed = toolInput.safeParse(block.input);
		const input: ToolInput = parsed.success ? parsed.data : {};
		const name = block.name;
		const action = toolAction(name);
		const json = block.input === undefined ? '' : JSON.stringify(block.input, null, 2);
		const step: DraftToolStep = {
			action,
			changes: [],
			command: null,
			durationMs: null,
			id,
			input: json === '' ? null : lineText(line, json, inputPath, 'json', TEXT_LIMITS.input),
			kind: 'tool',
			matches: null,
			output: null,
			plan: null,
			server: null,
			status: 'unknown',
			subagent: null,
			subject: toolSubject(input),
			time,
			toolName: name,
		};
		if (action === 'run') {
			step.command = { commandLine: input.command ?? '', exitCode: null, workingDirectory: null };
		}
		if (action === 'mcp') {
			const [, server = null] = name.split('__');
			step.server = server;
		}
		if (action === 'subagent') {
			step.subagent = {
				agentType: input.subagent_type ?? null,
				conversation: null,
				description: input.description ?? input.summary ?? input.message ?? null,
			};
		}
		if (input.todos !== undefined) {
			step.plan = input.todos.map(({ content, status }) => ({
				status: PLAN_STATUSES.get(status) ?? 'pending',
				text: content,
			}));
		}
		const path = input.file_path ?? input.notebook_path;
		if (action === 'edit' && path !== undefined) {
			step.changes = [this.#inputChange(line, inputPath, path, input)];
		}
		this.#steps.set(block.id, step);
		if (time !== null) this.#stepTimes.set(step, time);
		return step;
	}

	/** The change an edit asks for, until its result says what it did. */
	#inputChange(
		line: JsonlLine,
		inputPath: readonly (number | string)[],
		path: string,
		input: ToolInput,
	): ConversationFileChange {
		if (input.old_string !== undefined && input.new_string !== undefined) {
			const diff = replacementText({ new_string: input.new_string, old_string: input.old_string });
			return {
				added: lineCount(input.new_string),
				change: 'edited',
				diff: lineText(line, diff, inputPath, 'replace', TEXT_LIMITS.diff),
				movedTo: null,
				path,
				removed: lineCount(input.old_string),
			};
		}
		if (input.content !== undefined) {
			return {
				added: lineCount(input.content),
				change: 'edited',
				diff: lineText(
					line,
					createdText(input.content),
					[...inputPath, 'content'],
					'created',
					TEXT_LIMITS.diff,
				),
				movedTo: null,
				path,
				removed: null,
			};
		}
		return { added: null, change: 'edited', diff: null, movedTo: null, path, removed: null };
	}

	#toolResult(
		block: z.infer<typeof toolResultBlock>,
		index: number,
		record: ClaudeRecordValue,
		line: JsonlLine,
		time: number | null,
	): void {
		const step = this.#steps.get(block.tool_use_id);
		if (step === undefined || this.#resolved.has(step)) return;
		this.#resolved.add(step);
		const output = plainText(block.content);
		const outputPath = ['message', 'content', index, 'content'];
		step.output =
			output === '' ? null : lineText(line, output, outputPath, 'text', TEXT_LIMITS.output);
		const started = this.#stepTimes.get(step);
		if (started !== undefined && time !== null) step.durationMs = Math.max(0, time - started);
		let status: ConversationToolStatus = block.is_error === true ? 'failed' : 'succeeded';
		if (output.startsWith(REJECTED) || record.permissionDecision?.decision === 'reject') {
			status = 'denied';
		} else if (output.startsWith(INTERRUPTED)) {
			status = 'interrupted';
		}
		const result = record.toolUseResult;
		const command = commandResult.safeParse(result);
		if (command.success && command.data.interrupted === true) status = 'interrupted';
		if (step.command !== null) {
			if (command.success && command.data.backgroundTaskId !== undefined) status = 'background';
			const exit = /^Exit code (\d+)/u.exec(output);
			let exitCode: number | null = null;
			if (exit !== null) exitCode = Number(exit[1]);
			else if (status === 'succeeded') exitCode = 0;
			step.command = { ...step.command, exitCode };
		}
		if (step.action === 'edit' && status === 'succeeded') this.#fileResult(step, result, line);
		if (step.action === 'search') {
			const search = searchResult.safeParse(result);
			if (search.success) step.matches = search.data.numLines ?? search.data.numFiles ?? null;
		}
		if (step.subagent !== null) {
			const agent = agentResult.safeParse(result);
			if (agent.success) {
				const { agentId, status: agentStatus, totalDurationMs } = agent.data;
				if (agentId !== undefined) {
					step.subagent = { ...step.subagent, conversation: { id: agentId } };
				}
				if (agentStatus === 'async_launched') status = 'background';
				if (totalDurationMs !== undefined) step.durationMs = totalDurationMs;
			}
		}
		step.status = status;
	}

	/** The change an edit made, as its result records it. */
	#fileResult(step: DraftToolStep, result: unknown, line: JsonlLine): void {
		const file = fileResult.safeParse(result);
		if (!file.success) return;
		const { content, filePath, structuredPatch, type } = file.data;
		const path = filePath ?? step.changes[0]?.path ?? step.subject;
		if (path === undefined || path === null) return;
		if (type === 'create') {
			step.action = 'create';
			const created = content ?? '';
			step.changes = [
				{
					added: lineCount(created),
					change: 'created',
					diff: lineText(
						line,
						createdText(created),
						['toolUseResult', 'content'],
						'created',
						TEXT_LIMITS.diff,
					),
					movedTo: null,
					path,
					removed: 0,
				},
			];
			return;
		}
		const counts = hunkCounts(structuredPatch);
		if (counts === null) return;
		step.changes = [
			{
				added: counts.added,
				change: 'edited',
				diff: lineText(
					line,
					patchText(structuredPatch),
					['toolUseResult', 'structuredPatch'],
					'patch',
					TEXT_LIMITS.diff,
				),
				movedTo: null,
				path,
				removed: counts.removed,
			},
		];
	}

	#system(record: ClaudeRecordValue, line: JsonlLine, events: ClaudeEvent[]): void {
		const time = recordTime(record.timestamp);
		const id = String(line.start);
		const notice = (topic: ConversationNotice['topic']): void => {
			const text = plainText(record.content);
			events.push({
				item: {
					id,
					kind: 'notice',
					text: lineText(
						line,
						text === '' ? (record.subtype ?? '') : text,
						['content'],
						'text',
						TEXT_LIMITS.notice,
					),
					time,
					topic,
				},
				kind: 'item',
			});
		};
		switch (record.subtype) {
			case 'turn_duration':
				events.push({ durationMs: record.durationMs ?? null, kind: 'turn-end' });
				return;
			case 'compact_boundary': {
				const metadata = record.compactMetadata;
				events.push({
					kind: 'separator',
					separator: {
						compaction: {
							summary: null,
							tokensAfter: metadata?.postTokens ?? null,
							tokensBefore: metadata?.preTokens ?? null,
							trigger: TRIGGERS.get(metadata?.trigger ?? '') ?? null,
						},
						id: `s${id}`,
						kind: 'separator',
						separator: 'compaction',
						time,
						turns: [],
					},
				});
				return;
			}
			case 'away_summary':
				notice('recap');
				return;
			case 'local_command':
				notice('command');
				return;
			case 'agents_killed':
			case 'informational':
				notice('system');
				return;
			case 'scheduled_task_fire':
				notice('task');
				return;
			default:
				events.push(this.#unrecognized(line, `system/${record.subtype ?? ''}`, 'record'));
		}
	}

	#attachment(record: ClaudeRecordValue, line: JsonlLine, events: ClaudeEvent[]): void {
		const parsed = attachmentValue.safeParse(record.attachment);
		if (!parsed.success) {
			events.push(this.#unrecognized(line, 'attachment', 'record'));
			return;
		}
		const attachment = parsed.data;
		if (HIDDEN_ATTACHMENTS.has(attachment.type)) return;
		const time = recordTime(record.timestamp);
		const id = String(line.start);
		if (attachment.type === 'queued_command') {
			const text = plainText(attachment.prompt);
			const shown = lineText(line, text, ['attachment', 'prompt'], 'text', TEXT_LIMITS.prompt);
			events.push({
				item:
					attachment.commandMode === 'task-notification'
						? {
								id,
								kind: 'notice',
								text: inlineText(taggedText(text, 'summary') ?? text),
								time,
								topic: 'task',
							}
						: { id, images: [], kind: 'user-message', text: shown, time, via: 'queued' },
				kind: 'item',
			});
			return;
		}
		if (attachment.type === 'hook_system_message') {
			const text = plainText(attachment.content);
			events.push({
				item: {
					id,
					kind: 'notice',
					text: lineText(line, text, ['attachment', 'content'], 'text', TEXT_LIMITS.notice),
					time,
					topic: 'system',
				},
				kind: 'item',
			});
			return;
		}
		events.push(this.#unrecognized(line, `attachment/${attachment.type}`, 'record'));
	}
}
