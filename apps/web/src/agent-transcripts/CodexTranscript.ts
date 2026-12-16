import { z } from 'zod';

import { RecordCensus, type CensusEntry, type RecordLanding } from '../agent-conversation-coverage';
import type {
	AgentConversation,
	ConversationFileChange,
	ConversationImage,
	ConversationItem,
	ConversationToolAction,
	ConversationToolStatus,
	ConversationUserMessage,
} from '../agent-conversation-model';
import { ConversationAssembler, type DraftToolStep, type DraftTurn } from './ConversationAssembler';
import type { JsonlLine } from './jsonl-lines';
import {
	createdText,
	diffCounts,
	encodeContentToken,
	inlineText,
	plainText,
} from './transcript-content';
import {
	commandText,
	firstLine,
	lineCount,
	lineText,
	recordTime,
	settleUnresolvedSteps,
	TEXT_LIMITS,
	type TranscriptContext,
	type TranscriptReader,
} from './transcript-reader';

/** Records that hold the session's settings and accounts, which no line shows, by where they land. */
const SETTINGS: ReadonlyMap<string, RecordLanding> = new Map([
	// What another Agent's message says shows from the message itself.
	['inter_agent_communication_metadata', 'duplicate'],
	['token_usage_record', 'controls'],
	['turn_context', 'controls'],
	['world_state', 'model-context'],
]);

/** Events that only account for the session, which no line shows. */
const ACCOUNTING_EVENTS: ReadonlyMap<string, RecordLanding> = new Map([
	['thread_settings_applied', 'controls'],
	['token_count', 'controls'],
]);

/** Response items that set up the model rather than say anything. */
const SETUP_ITEMS: ReadonlyMap<string, RecordLanding> = new Map([
	['additional_tools', 'model-context'],
	['configuration_update', 'controls'],
]);

/** Where an item lands, by its type. */
const ITEM_LANDINGS: ReadonlyMap<string, RecordLanding> = new Map([
	['AgentMessage', 'text'],
	['CollabAgentToolCall', 'step'],
	['CommandExecution', 'step'],
	['ContextCompaction', 'divider'],
	['Extension', 'step'],
	['FileChange', 'step'],
	['FunctionCallOutput', 'details'],
	['ImageView', 'step'],
	['McpToolCall', 'step'],
	['Plan', 'plan'],
	['Reasoning', 'thinking'],
	['SubAgentActivity', 'subagent'],
	['UserMessage', 'message'],
]);

/** Where a call lands, by its name without its namespace, where that is not a step's line. */
const CALL_LANDINGS: ReadonlyMap<string, RecordLanding> = new Map([
	['list_agents', 'internal'],
	['request_user_input', 'question'],
	['request_user_input_async', 'question'],
	['send_message_to_user_async', 'text'],
	['spawn_agent', 'subagent'],
	['tool_search', 'internal'],
	['update_plan', 'plan'],
]);

/** Text Codex puts in a user message for the model, which the person did not write. */
const INJECTED =
	/^(?:<environment_context>|<user_instructions>|<permissions instructions>|# AGENTS\.md)/u;

const SUBAGENT_CALLS: ReadonlySet<string> = new Set([
	'close_agent',
	'followup_task',
	'list_agents',
	'send_message',
	'spawn_agent',
	'wait',
	'wait_agent',
]);

const optionalString = z.string().optional().catch(undefined);
const optionalNumber = z.number().optional().catch(undefined);

const codexLine = z.object({
	payload: z.unknown().optional(),
	timestamp: optionalString,
	type: z.string(),
});
const typedPayload = z.object({ type: z.string() });
const sessionMeta = z.object({ cwd: optionalString, id: optionalString });
const itemCompleted = z.object({
	completed_at_ms: optionalNumber,
	item: z.unknown().optional(),
	started_at_ms: optionalNumber,
	turn_id: z.string(),
});
const turnEvent = z.object({
	duration_ms: optionalNumber,
	error: z.object({ message: optionalString }).optional().catch(undefined),
	turn_id: z.string(),
});
const itemType = z.object({ id: z.string(), type: z.string() });
const contentBlocks = z.array(z.unknown()).catch([]);
const textBlock = z.object({ text: z.string(), type: z.string() });
const localImageBlock = z.object({ path: z.string(), type: z.literal('local_image') });
const imageUrlBlock = z.object({ image_url: z.string(), type: z.enum(['image', 'input_image']) });

const userMessageItem = z.object({ content: contentBlocks });
const agentMessageItem = z.object({
	content: contentBlocks,
	phase: optionalString,
	questions: z
		.array(z.object({ title: z.string() }))
		.optional()
		.catch(undefined),
});
const reasoningItem = z.object({ raw_content: contentBlocks, summary_text: contentBlocks });
const commandItem = z.object({
	aggregated_output: optionalString,
	command: z.array(z.string()).catch([]),
	cwd: optionalString,
	duration: z.object({ nanos: z.number(), secs: z.number() }).optional().catch(undefined),
	exit_code: z.number().nullable().optional().catch(undefined),
	parsed_cmd: z
		.array(
			z.object({
				cmd: optionalString,
				name: optionalString,
				path: optionalString,
				query: optionalString,
				type: z.string(),
			}),
		)
		.catch([]),
	status: optionalString,
});
const fileChangeItem = z.object({
	changes: z
		.record(
			z.string(),
			z.object({
				content: optionalString,
				move_path: z.string().nullable().optional().catch(undefined),
				type: z.string(),
				unified_diff: optionalString,
			}),
		)
		.catch({}),
	status: optionalString,
});
const subagentItem = z.object({
	agent_path: optionalString,
	agent_thread_id: optionalString,
	kind: optionalString,
});
const extensionItem = z.object({
	action: z
		.object({
			queries: z.array(z.string()).nullable().optional().catch(undefined),
			query: z.string().nullable().optional().catch(undefined),
			url: z.string().nullable().optional().catch(undefined),
		})
		.optional()
		.catch(undefined),
	durationMs: optionalNumber,
	kind: optionalString,
	query: optionalString,
	results: z.array(z.unknown()).optional().catch(undefined),
});
const imageViewItem = z.object({ path: optionalString });
const collaborationItem = z.object({
	receiver_thread_ids: z.array(z.string()).catch([]),
	status: optionalString,
	tool: optionalString,
});
const mcpItem = z.object({
	arguments: z.unknown().optional(),
	duration: z.object({ nanos: z.number(), secs: z.number() }).optional().catch(undefined),
	result: z
		.object({ content: z.unknown().optional(), isError: z.boolean().optional().catch(undefined) })
		.nullable()
		.optional()
		.catch(undefined),
	server: optionalString,
	status: optionalString,
	tool: optionalString,
});

const responseMessage = z.object({
	content: contentBlocks,
	phase: optionalString,
	role: z.string(),
});
const responseReasoning = z.object({ summary: contentBlocks });
const functionCall = z.object({
	arguments: optionalString,
	call_id: z.string(),
	name: z.string(),
	namespace: optionalString,
});
const customToolCall = z.object({ call_id: z.string(), input: optionalString, name: z.string() });
const callOutput = z.object({ call_id: z.string(), output: z.unknown().optional() });
/** A call's output that names the call's tool instead of pairing with a call record. */
const namedOutput = z.object({
	id: z.string(),
	name: z.string(),
	namespace: optionalString,
	output: z.unknown().optional(),
});
const planItem = z.object({ text: z.string() });
const agentMessage = z.object({
	author: optionalString,
	content: contentBlocks,
	recipient: optionalString,
});
const callArguments = z.object({
	cmd: optionalString,
	command: z
		.union([z.array(z.string()), z.string()])
		.optional()
		.catch(undefined),
	workdir: optionalString,
});
const outputMetadata = z.object({
	metadata: z.object({ exit_code: z.number() }).optional().catch(undefined),
	output: optionalString,
});

const STATUSES: ReadonlyMap<string, ConversationToolStatus> = new Map([
	['completed', 'succeeded'],
	['declined', 'denied'],
	['failed', 'failed'],
	['in_progress', 'running'],
]);

const ITEM_PATH = ['payload', 'item'] as const;

function durationOf(
	duration: { readonly nanos: number; readonly secs: number } | undefined,
): number | null {
	return duration === undefined ? null : duration.secs * 1000 + Math.round(duration.nanos / 1e6);
}

/**
 * A folder as a path on the computer that ran Codex: its app writes a command's folder as a `file:`
 * address, and the rest of a record as a path, so the two compare as the same folder.
 */
function localPath(folder: string | undefined): string | null {
	if (folder === undefined) return null;
	if (!folder.startsWith('file:')) return folder;
	let path: string;
	try {
		path = decodeURIComponent(new URL(folder).pathname);
	} catch {
		return folder;
	}
	// A Windows drive's address keeps a slash before the drive, which its path does not.
	return /^\/[a-z]:/iu.test(path) ? path.slice(1).replaceAll('/', '\\') : path;
}

function blockTexts(blocks: readonly unknown[]): string {
	return blocks
		.map((block) => {
			if (typeof block === 'string') return block;
			const text = textBlock.safeParse(block);
			return text.success ? text.data.text : '';
		})
		.filter((text) => text !== '')
		.join('\n');
}

/** An assembler with the Codex turn it is building, which items name by id. */
interface CodexAssembly {
	readonly assembler: ConversationAssembler;
	/** Codex's id of the turn being built. */
	turnId: string | null;
}

function step(
	id: string,
	time: number | null,
	action: ConversationToolAction,
	toolName: string,
	subject: string | null,
): DraftToolStep {
	return {
		action,
		changes: [],
		command: null,
		durationMs: null,
		id,
		input: null,
		kind: 'tool',
		matches: null,
		output: null,
		plan: null,
		server: null,
		status: 'unknown',
		subagent: null,
		subject,
		time,
		toolName,
	};
}

/**
 * Codex's rollout of one thread. Its items, recorded as each completes, are the conversation; a
 * rollout written before Codex recorded items shows its model messages and calls instead. A call
 * that no item stands for, such as a wait on another Agent, shows as a step of its own.
 */
export class CodexTranscript implements TranscriptReader {
	readonly #census = new RecordCensus();
	/**
	 * The records only the messages and calls show, which repeat the items where the rollout records
	 * items.
	 */
	readonly #fallbackCensus = new RecordCensus();
	/** Each call's type and landing, which is a repeat where an item stands for the call. */
	readonly #callCensus = new Map<
		string,
		{ readonly type: string; readonly landing: RecordLanding }
	>();
	#finishedCensus: readonly CensusEntry[] = [];
	readonly #context: TranscriptContext;
	readonly #events: CodexAssembly = { assembler: new ConversationAssembler(), turnId: null };
	/** The messages and calls, until an item shows that the rollout records items. */
	#fallback: CodexAssembly | null = { assembler: new ConversationAssembler(), turnId: null };
	readonly #calls = new Map<string, DraftToolStep>();
	readonly #fallbackCalls = new Map<string, DraftToolStep>();
	readonly #callTurns = new Map<DraftToolStep, DraftTurn>();
	readonly #itemIds = new Set<string>();
	readonly #resolved = new Set<ConversationItem>();
	#firstPrompt: string | null = null;
	#id: string | null = null;
	#workspace: string | null = null;

	constructor(context: TranscriptContext) {
		this.#context = context;
	}

	read(line: JsonlLine): void {
		let value: unknown;
		try {
			value = JSON.parse(line.text);
		} catch {
			this.#unrecognized(line, 'invalid-line', null, 'line');
			return;
		}
		const parsed = codexLine.safeParse(value);
		if (!parsed.success) {
			this.#unrecognized(line, 'record', null, 'record');
			return;
		}
		const { payload, timestamp, type } = parsed.data;
		const time = recordTime(timestamp);
		if (type === 'session_meta') {
			this.#census.count(type, 'header');
			const meta = sessionMeta.safeParse(payload);
			if (meta.success) {
				this.#id ??= meta.data.id ?? null;
				this.#workspace ??= localPath(meta.data.cwd);
			}
			return;
		}
		const setting = SETTINGS.get(type);
		if (setting !== undefined) {
			this.#census.count(type, setting);
			return;
		}
		if (type === 'compacted') {
			if (this.#fallback !== null) {
				this.#fallbackCensus.count(type, 'divider');
				this.#separate(this.#fallback, line, time);
			}
			return;
		}
		const typed = typedPayload.safeParse(payload);
		const kind = typed.success ? typed.data.type : '';
		if (type === 'event_msg') this.#event(kind, payload, line, time);
		else if (type === 'response_item') this.#response(kind, payload, line, time);
		else this.#unrecognized(line, kind === '' ? type : `${type}/${kind}`, time, 'record');
	}

	finish(): AgentConversation {
		const fallback = this.#fallback;
		const { assembler } = fallback ?? this.#events;
		if (fallback === null) {
			// A call an item stands for shows as that item.
			for (const [callId, call] of this.#calls) {
				const turn = this.#callTurns.get(call);
				if (turn === undefined || !this.#itemIds.has(callId)) continue;
				turn.items = turn.items.filter((item) => item !== call);
			}
		}
		const entries = assembler.finish((turn, last) => {
			if (turn.ending === 'unfinished' && !last) turn.ending = 'interrupted';
			if (turn.ending === 'completed' && turn.items.at(-1)?.kind === 'error')
				turn.ending = 'failed';
			settleUnresolvedSteps(turn, this.#resolved);
		});
		const census = new RecordCensus();
		census.add(this.#census.entries());
		census.add(this.#fallbackCensus.entries(), fallback === null ? 'duplicate' : null);
		for (const [callId, { landing, type }] of this.#callCensus) {
			census.count(type, fallback === null && this.#itemIds.has(callId) ? 'duplicate' : landing);
		}
		this.#finishedCensus = census.entries();
		return {
			entries,
			id: this.#id ?? this.#context.id ?? 'codex',
			source: 'codex',
			title: this.#context.title ?? this.#firstPrompt,
			truncatedStart: this.#context.partial,
			workspace: this.#workspace ?? this.#context.workspace,
		};
	}

	census(): readonly CensusEntry[] {
		return this.#finishedCensus;
	}

	#assemblies(): CodexAssembly[] {
		return this.#fallback === null ? [this.#events] : [this.#events, this.#fallback];
	}

	#unrecognized(
		line: JsonlLine,
		typeName: string,
		time: number | null,
		mode: 'line' | 'record',
	): void {
		this.#census.count(typeName, 'unrecognized');
		const record = {
			id: `u${String(line.start)}`,
			record: { token: encodeContentToken({ end: line.end, mode, path: [], start: line.start }) },
			typeName,
		};
		for (const { assembler } of this.#assemblies()) assembler.unrecognized(record, time);
	}

	/** The turn of an assembly that Codex names, started where it is another than the last. */
	#turnOf(assembly: CodexAssembly, turnId: string, id: string, time: number | null): DraftTurn {
		const open = assembly.assembler.turn;
		if (assembly.turnId === turnId && open !== null && !open.closed) return open;
		if (assembly.turnId === turnId && open === null) return assembly.assembler.open(id, time);
		assembly.turnId = turnId;
		return assembly.assembler.start(id, null, time);
	}

	#separate(assembly: CodexAssembly, line: JsonlLine, time: number | null): void {
		assembly.assembler.separate({
			compaction: { summary: null, tokensAfter: null, tokensBefore: null, trigger: null },
			id: `s${String(line.start)}`,
			kind: 'separator',
			separator: 'compaction',
			time,
			turns: [],
		});
	}

	#event(kind: string, payload: unknown, line: JsonlLine, time: number | null): void {
		const accounting = ACCOUNTING_EVENTS.get(kind);
		if (accounting !== undefined) {
			this.#census.count(`event_msg/${kind}`, accounting);
			return;
		}
		const id = `t${String(line.start)}`;
		if (kind === 'item_completed') {
			const completed = itemCompleted.safeParse(payload);
			if (!completed.success) {
				this.#unrecognized(line, 'event_msg/item_completed', time, 'record');
				return;
			}
			this.#fallback = null;
			const {
				completed_at_ms: completedAt,
				item,
				started_at_ms: startedAt,
				turn_id: turnId,
			} = completed.data;
			const turn = this.#turnOf(this.#events, turnId, id, startedAt ?? time);
			if (completedAt !== undefined) turn.lastTime = completedAt;
			this.#item(item, line, startedAt ?? time, completedAt ?? null, turn);
			return;
		}
		if (kind === 'task_started' || kind === 'task_complete' || kind === 'turn_aborted') {
			const event = turnEvent.safeParse(payload);
			if (!event.success) {
				this.#unrecognized(line, `event_msg/${kind}`, time, 'record');
				return;
			}
			this.#census.count(`event_msg/${kind}`, 'fold');
			for (const assembly of this.#assemblies()) {
				const turn = this.#turnOf(assembly, event.data.turn_id, id, time);
				if (kind === 'task_started') continue;
				const message = event.data.error?.message;
				if (message !== undefined) {
					assembly.assembler.add({
						id: String(line.start),
						kind: 'error',
						text: inlineText(message),
						time,
					});
				}
				const ended = assembly.assembler.turn ?? turn;
				if (kind === 'turn_aborted') ended.ending = 'interrupted';
				else ended.ending = message === undefined ? 'completed' : 'failed';
				ended.durationMs = event.data.duration_ms ?? ended.durationMs;
				ended.closed = true;
			}
			return;
		}
		this.#unrecognized(line, `event_msg/${kind}`, time, 'record');
	}

	#item(
		value: unknown,
		line: JsonlLine,
		time: number | null,
		completedAt: number | null,
		turn: DraftTurn,
	): void {
		const typed = itemType.safeParse(value);
		if (!typed.success) {
			this.#unrecognized(line, 'item', time, 'record');
			return;
		}
		const { id: itemId, type } = typed.data;
		this.#itemIds.add(itemId);
		const id = String(line.start);
		const assembler = this.#events.assembler;
		const elapsed = time !== null && completedAt !== null ? Math.max(0, completedAt - time) : null;
		const add = (item: ConversationItem): void => {
			if (item.kind === 'tool') this.#resolved.add(item);
			assembler.add(item);
		};
		const landing = ITEM_LANDINGS.get(type);
		if (landing !== undefined && this.#readItem(type, value, line, id, time, elapsed, turn, add)) {
			this.#census.count(`item/${type}`, landing);
			return;
		}
		this.#unrecognized(line, `item/${type}`, time, 'record');
	}

	/** Reads an item of a type the reader knows; answers whether it read as its type says. */
	#readItem(
		type: string,
		value: unknown,
		line: JsonlLine,
		id: string,
		time: number | null,
		elapsed: number | null,
		turn: DraftTurn,
		add: (item: ConversationItem) => void,
	): boolean {
		switch (type) {
			case 'UserMessage': {
				const message = this.#userMessage(value, line, id, time);
				if (message === null) return false;
				if (turn.prompt === null && turn.items.length === 0 && !turn.continued) {
					turn.prompt = message;
				} else {
					add({ ...message, via: 'queued' });
				}
				return true;
			}
			case 'AgentMessage': {
				const parsed = agentMessageItem.safeParse(value);
				if (!parsed.success) return false;
				const questions = (parsed.data.questions ?? []).map(({ title }) => `- ${title}`);
				const text = [blockTexts(parsed.data.content), ...questions].join('\n');
				if (text.trim() === '') return true;
				add({
					id,
					kind: 'assistant-message',
					role: parsed.data.phase === 'commentary' ? 'commentary' : 'answer',
					text: lineText(line, text, [...ITEM_PATH, 'content'], 'text', TEXT_LIMITS.reply),
					time,
				});
				return true;
			}
			case 'Reasoning': {
				const parsed = reasoningItem.safeParse(value);
				if (!parsed.success) return false;
				const summary = blockTexts(parsed.data.summary_text);
				const text = summary === '' ? blockTexts(parsed.data.raw_content) : summary;
				const field = summary === '' ? 'raw_content' : 'summary_text';
				add({
					durationMs: elapsed,
					id,
					kind: 'thinking',
					text:
						text === ''
							? null
							: lineText(line, text, [...ITEM_PATH, field], 'text', TEXT_LIMITS.thinking),
					time,
				});
				return true;
			}
			case 'CommandExecution': {
				const parsed = commandItem.safeParse(value);
				if (!parsed.success) return false;
				add(this.#command(parsed.data, line, id, time));
				return true;
			}
			case 'FileChange': {
				const parsed = fileChangeItem.safeParse(value);
				if (!parsed.success) return false;
				add(this.#fileChange(parsed.data, line, id, time));
				return true;
			}
			case 'SubAgentActivity': {
				const parsed = subagentItem.safeParse(value);
				if (!parsed.success) return false;
				const activity = step(id, time, 'subagent', type, parsed.data.agent_path ?? null);
				const thread = parsed.data.agent_thread_id;
				activity.subagent = {
					agentType: parsed.data.kind ?? null,
					conversation: thread === undefined ? null : { id: thread },
					description: parsed.data.agent_path ?? null,
				};
				activity.status = 'succeeded';
				add(activity);
				return true;
			}
			case 'Extension': {
				const parsed = extensionItem.safeParse(value);
				if (!parsed.success) return false;
				add(this.#extension(parsed.data, id, time));
				return true;
			}
			case 'ContextCompaction':
				this.#separate(this.#events, line, time);
				return true;
			case 'ImageView': {
				const parsed = imageViewItem.safeParse(value);
				if (!parsed.success) return false;
				const view = step(id, time, 'read', type, parsed.data.path ?? null);
				view.status = 'succeeded';
				add(view);
				return true;
			}
			case 'CollabAgentToolCall': {
				const parsed = collaborationItem.safeParse(value);
				if (!parsed.success) return false;
				const thread = parsed.data.receiver_thread_ids[0];
				const call = step(id, time, 'subagent', parsed.data.tool ?? type, null);
				call.subagent = {
					agentType: null,
					conversation: thread === undefined ? null : { id: thread },
					description: null,
				};
				call.status = STATUSES.get(parsed.data.status ?? '') ?? 'unknown';
				call.durationMs = elapsed;
				add(call);
				return true;
			}
			case 'McpToolCall': {
				const parsed = mcpItem.safeParse(value);
				if (!parsed.success) return false;
				add(this.#mcp(parsed.data, line, id, time));
				return true;
			}
			case 'FunctionCallOutput': {
				const parsed = namedOutput.safeParse(value);
				if (!parsed.success) return false;
				add(this.#namedOutput(parsed.data, line, [...ITEM_PATH, 'output'], id, time));
				return true;
			}
			case 'Plan': {
				const parsed = planItem.safeParse(value);
				if (!parsed.success) return false;
				add({
					id,
					kind: 'assistant-message',
					role: 'answer',
					text: lineText(line, parsed.data.text, [...ITEM_PATH, 'text'], 'text', TEXT_LIMITS.reply),
					time,
				});
				return true;
			}
			default:
				return false;
		}
	}

	#userMessage(
		value: unknown,
		line: JsonlLine,
		id: string,
		time: number | null,
	): ConversationUserMessage | null {
		const parsed = userMessageItem.safeParse(value);
		if (!parsed.success) return null;
		const texts: string[] = [];
		const images: ConversationImage[] = [];
		parsed.data.content.forEach((block, index) => {
			const local = localImageBlock.safeParse(block);
			if (local.success) {
				images.push({ kind: 'file', path: local.data.path });
				return;
			}
			const image = imageUrlBlock.safeParse(block);
			if (image.success) {
				const path = [...ITEM_PATH, 'content', index, 'image_url'];
				images.push({
					kind: 'content',
					mediaType: 'image',
					reference: {
						token: encodeContentToken({ end: line.end, mode: 'text', path, start: line.start }),
					},
				});
				return;
			}
			const text = textBlock.safeParse(block);
			if (text.success) texts.push(text.data.text);
		});
		const text = texts.join('\n');
		this.#firstPrompt ??= text === '' ? null : firstLine(text).slice(0, 200);
		return {
			id,
			images,
			kind: 'user-message',
			text: lineText(line, text, [...ITEM_PATH, 'content'], 'text', TEXT_LIMITS.prompt),
			time,
			via: 'typed',
		};
	}

	#command(
		item: z.infer<typeof commandItem>,
		line: JsonlLine,
		id: string,
		time: number | null,
	): DraftToolStep {
		const parsedCommands = item.parsed_cmd;
		const reads = parsedCommands.filter(({ type }) => type === 'read' || type === 'list_files');
		const search = parsedCommands.find(({ type }) => type === 'search');
		let action: ConversationToolAction = 'run';
		let subject: string | null = null;
		const commandLine = commandText(item.command);
		if (search !== undefined) {
			action = 'search';
			subject = search.query ?? search.cmd ?? null;
		} else if (reads.length > 0 && reads.length === parsedCommands.length) {
			action = 'read';
			subject = reads[0]?.path ?? reads[0]?.name ?? null;
		} else {
			subject = firstLine(commandLine);
		}
		const command = step(id, time, action, 'CommandExecution', subject);
		const exitCode = item.exit_code ?? null;
		let status = STATUSES.get(item.status ?? '') ?? 'unknown';
		if (status === 'succeeded' && exitCode !== null && exitCode !== 0) status = 'failed';
		command.status = status;
		command.command = { commandLine, exitCode, workingDirectory: localPath(item.cwd) };
		command.durationMs = durationOf(item.duration);
		const output = item.aggregated_output ?? '';
		command.output =
			output === ''
				? null
				: lineText(line, output, [...ITEM_PATH, 'aggregated_output'], 'text', TEXT_LIMITS.output);
		return command;
	}

	#fileChange(
		item: z.infer<typeof fileChangeItem>,
		line: JsonlLine,
		id: string,
		time: number | null,
	): DraftToolStep {
		const changes: ConversationFileChange[] = Object.entries(item.changes).map(([path, change]) => {
			const changePath = [...ITEM_PATH, 'changes', path];
			if (change.type === 'add') {
				const content = change.content ?? '';
				return {
					added: lineCount(content),
					change: 'created',
					diff: lineText(
						line,
						createdText(content),
						[...changePath, 'content'],
						'created',
						TEXT_LIMITS.diff,
					),
					movedTo: null,
					path,
					removed: 0,
				};
			}
			if (change.type === 'delete') {
				const removed = change.content === undefined ? null : lineCount(change.content);
				return { added: 0, change: 'deleted', diff: null, movedTo: null, path, removed };
			}
			const diff = change.unified_diff ?? '';
			const counts = diffCounts(diff);
			const movedTo = change.move_path ?? null;
			return {
				added: counts.added,
				change: movedTo === null ? 'edited' : 'moved',
				diff:
					diff === ''
						? null
						: lineText(line, diff, [...changePath, 'unified_diff'], 'text', TEXT_LIMITS.diff),
				movedTo,
				path,
				removed: counts.removed,
			};
		});
		let action: ConversationToolAction = 'edit';
		if (changes.length > 0 && changes.every(({ change }) => change === 'created'))
			action = 'create';
		if (changes.length > 0 && changes.every(({ change }) => change === 'deleted'))
			action = 'delete';
		const fileStep = step(id, time, action, 'FileChange', changes[0]?.path ?? null);
		fileStep.changes = changes;
		fileStep.status = STATUSES.get(item.status ?? '') ?? 'unknown';
		return fileStep;
	}

	#extension(item: z.infer<typeof extensionItem>, id: string, time: number | null): DraftToolStep {
		const kind = item.kind ?? 'Extension';
		if (kind === 'web.search') {
			const action = item.action;
			const subject = item.query ?? action?.query ?? action?.queries?.[0] ?? action?.url ?? null;
			const search = step(id, time, 'web', kind, subject === '' ? null : subject);
			search.matches = item.results?.length ?? null;
			search.status = 'succeeded';
			return search;
		}
		const other = step(id, time, 'other', kind, null);
		other.durationMs = item.durationMs ?? null;
		other.status = 'succeeded';
		return other;
	}

	#mcp(
		item: z.infer<typeof mcpItem>,
		line: JsonlLine,
		id: string,
		time: number | null,
	): DraftToolStep {
		const call = step(id, time, 'mcp', item.tool ?? 'McpToolCall', null);
		call.server = item.server ?? null;
		const input = item.arguments === undefined ? '' : JSON.stringify(item.arguments, null, 2);
		call.input =
			input === ''
				? null
				: lineText(line, input, [...ITEM_PATH, 'arguments'], 'json', TEXT_LIMITS.input);
		const output = plainText(item.result?.content);
		call.output =
			output === ''
				? null
				: lineText(line, output, [...ITEM_PATH, 'result', 'content'], 'text', TEXT_LIMITS.output);
		let status = STATUSES.get(item.status ?? '') ?? 'unknown';
		if (item.result?.isError === true) status = 'failed';
		call.status = status;
		call.durationMs = durationOf(item.duration);
		return call;
	}

	#response(kind: string, payload: unknown, line: JsonlLine, time: number | null): void {
		const type = `response_item/${kind}`;
		const setup = SETUP_ITEMS.get(kind);
		if (setup !== undefined) {
			this.#census.count(type, setup);
			return;
		}
		const id = String(line.start);
		const fallback = this.#fallback;
		switch (kind) {
			case 'message': {
				const parsed = responseMessage.safeParse(payload);
				if (!parsed.success) break;
				const { role } = parsed.data;
				if (role === 'developer') {
					this.#census.count(`${type}/${role}`, 'model-context');
					return;
				}
				if (fallback === null) {
					this.#census.count(`${type}/${role}`, 'duplicate');
					return;
				}
				this.#fallbackCensus.count(`${type}/${role}`, role === 'user' ? 'message' : 'text');
				this.#fallbackMessage(fallback, parsed.data, line, id, time);
				return;
			}
			case 'reasoning': {
				if (fallback === null) {
					this.#census.count(type, 'duplicate');
					return;
				}
				const parsed = responseReasoning.safeParse(payload);
				if (!parsed.success) break;
				this.#fallbackCensus.count(type, 'thinking');
				const text = blockTexts(parsed.data.summary);
				fallback.assembler.add({
					durationMs: null,
					id,
					kind: 'thinking',
					text:
						text === ''
							? null
							: lineText(line, text, ['payload', 'summary'], 'text', TEXT_LIMITS.thinking),
					time,
				});
				return;
			}
			case 'function_call':
			case 'custom_tool_call':
				this.#call(kind, payload, line, id, time);
				return;
			case 'function_call_output':
			case 'custom_tool_call_output': {
				const parsed = callOutput.safeParse(payload);
				if (parsed.success) {
					this.#census.count(type, 'details');
					this.#callOutput(parsed.data, line);
					return;
				}
				const named = namedOutput.safeParse(payload);
				if (!named.success) break;
				// Recorded items hold the same output as an item of its own.
				if (fallback === null) this.#census.count(type, 'duplicate');
				else {
					this.#fallbackCensus.count(type, 'details');
					fallback.assembler.add(
						this.#namedOutput(named.data, line, ['payload', 'output'], id, time),
					);
				}
				return;
			}
			case 'agent_message': {
				const parsed = agentMessage.safeParse(payload);
				if (!parsed.success) break;
				this.#census.count(type, 'trigger');
				const text = blockTexts(parsed.data.content);
				const from = parsed.data.author ?? '';
				const notice: ConversationItem = {
					id,
					kind: 'notice',
					text: lineText(
						line,
						from === '' ? text : `${from}: ${text}`,
						['payload', 'content'],
						'text',
						TEXT_LIMITS.notice,
					),
					time,
					topic: 'message',
				};
				for (const { assembler } of this.#assemblies()) assembler.add(notice);
				return;
			}
			default:
				break;
		}
		this.#unrecognized(line, `response_item/${kind}`, time, 'record');
	}

	#fallbackMessage(
		fallback: CodexAssembly,
		message: z.infer<typeof responseMessage>,
		line: JsonlLine,
		id: string,
		time: number | null,
	): void {
		const text = blockTexts(message.content);
		if (message.role === 'user') {
			if (text === '' || INJECTED.test(text)) return;
			this.#firstPrompt ??= firstLine(text).slice(0, 200);
			const prompt: ConversationUserMessage = {
				id,
				images: [],
				kind: 'user-message',
				text: lineText(line, text, ['payload', 'content'], 'text', TEXT_LIMITS.prompt),
				time,
				via: 'typed',
			};
			const turn = fallback.assembler.turn;
			if (turn !== null && !turn.closed && turn.prompt === null && turn.items.length === 0) {
				turn.prompt = prompt;
			} else {
				fallback.turnId = null;
				fallback.assembler.start(`t${id}`, prompt, time);
			}
			return;
		}
		if (message.role !== 'assistant' || text.trim() === '') return;
		let role: 'answer' | 'commentary' | null = null;
		if (message.phase === 'commentary') role = 'commentary';
		else if (message.phase === 'final_answer') role = 'answer';
		fallback.assembler.add({
			id,
			kind: 'assistant-message',
			role,
			text: lineText(line, text, ['payload', 'content'], 'text', TEXT_LIMITS.reply),
			time,
		});
	}

	#call(
		kind: 'custom_tool_call' | 'function_call',
		payload: unknown,
		line: JsonlLine,
		id: string,
		time: number | null,
	): void {
		let name: string;
		let callId: string;
		let input: string;
		if (kind === 'function_call') {
			const parsed = functionCall.safeParse(payload);
			if (!parsed.success) {
				this.#unrecognized(line, `response_item/${kind}`, time, 'record');
				return;
			}
			const { namespace } = parsed.data;
			name = namespace === undefined ? parsed.data.name : `${namespace}.${parsed.data.name}`;
			callId = parsed.data.call_id;
			input = parsed.data.arguments ?? '';
		} else {
			const parsed = customToolCall.safeParse(payload);
			if (!parsed.success) {
				this.#unrecognized(line, `response_item/${kind}`, time, 'record');
				return;
			}
			name = parsed.data.name;
			callId = parsed.data.call_id;
			input = parsed.data.input ?? '';
		}
		const field = kind === 'function_call' ? 'arguments' : 'input';
		const type = `response_item/${kind}/${name}`;
		const landing = CALL_LANDINGS.get(name.slice(name.lastIndexOf('.') + 1)) ?? 'step';
		const make = (): DraftToolStep => {
			const call = this.#callStep(name, input, id, time);
			call.input =
				input === '' ? null : lineText(line, input, ['payload', field], 'text', TEXT_LIMITS.input);
			return call;
		};
		const fallback = this.#fallback;
		if (fallback !== null) {
			const call = make();
			this.#fallbackCalls.set(callId, call);
			fallback.assembler.add(call);
		}
		// A shell command a script runs shows as the command's own item.
		if (kind === 'custom_tool_call' && name === 'exec') {
			if (fallback === null) this.#census.count(type, 'duplicate');
			else this.#fallbackCensus.count(type, landing);
			return;
		}
		this.#callCensus.set(callId, { landing, type });
		const call = make();
		this.#calls.set(callId, call);
		this.#callTurns.set(call, this.#events.assembler.add(call));
	}

	#callStep(name: string, input: string, id: string, time: number | null): DraftToolStep {
		const bare = name.slice(name.lastIndexOf('.') + 1);
		if (bare === 'shell' || bare === 'exec_command' || bare === 'local_shell') {
			let argumentsValue: unknown = null;
			try {
				argumentsValue = JSON.parse(input);
			} catch {
				argumentsValue = null;
			}
			const parsed = callArguments.safeParse(argumentsValue);
			const command = parsed.success ? (parsed.data.command ?? parsed.data.cmd ?? '') : '';
			const commandLine = typeof command === 'string' ? command : commandText(command);
			const run = step(id, time, 'run', name, firstLine(commandLine));
			run.command = {
				commandLine,
				exitCode: null,
				workingDirectory: parsed.success ? localPath(parsed.data.workdir) : null,
			};
			return run;
		}
		if (bare === 'apply_patch') return step(id, time, 'edit', name, null);
		if (bare === 'update_plan') return step(id, time, 'plan', name, null);
		return step(id, time, SUBAGENT_CALLS.has(bare) ? 'subagent' : 'other', name, null);
	}

	/** A step from an output that names its tool, which no call record pairs with. */
	#namedOutput(
		output: z.infer<typeof namedOutput>,
		line: JsonlLine,
		outputPath: readonly (number | string)[],
		id: string,
		time: number | null,
	): DraftToolStep {
		const { namespace } = output;
		const name = namespace === undefined ? output.name : `${namespace}.${output.name}`;
		const call = this.#callStep(name, '', id, time);
		const text = plainText(output.output);
		call.output = text === '' ? null : lineText(line, text, outputPath, 'text', TEXT_LIMITS.output);
		call.status = 'succeeded';
		this.#resolved.add(call);
		return call;
	}

	#callOutput(output: z.infer<typeof callOutput>, line: JsonlLine): void {
		const text = plainText(output.output);
		let shown = text;
		let exitCode: number | null = null;
		try {
			const parsed = outputMetadata.safeParse(JSON.parse(text));
			if (parsed.success) {
				shown = parsed.data.output ?? text;
				exitCode = parsed.data.metadata?.exit_code ?? null;
			}
		} catch {
			// Output that is not JSON shows as it is.
		}
		const apply = (call: DraftToolStep | undefined): void => {
			if (call === undefined || this.#resolved.has(call)) return;
			this.#resolved.add(call);
			call.output =
				shown === ''
					? null
					: lineText(line, shown, ['payload', 'output'], 'text', TEXT_LIMITS.output);
			call.status = exitCode !== null && exitCode !== 0 ? 'failed' : 'succeeded';
			if (call.command !== null) call.command = { ...call.command, exitCode };
		};
		apply(this.#calls.get(output.call_id));
		apply(this.#fallbackCalls.get(output.call_id));
	}
}
