import { z } from 'zod';

import { RecordCensus, type CensusEntry, type RecordLanding } from '../agent-conversation-coverage';
import type {
	AgentConversation,
	ConversationImage,
	ConversationItem,
	ConversationToolAction,
	ConversationToolStatus,
} from '../agent-conversation-model';
import { ConversationAssembler, type DraftToolStep, type DraftTurn } from './ConversationAssembler';
import type { JsonlLine } from './jsonl-lines';
import {
	antigravityMessageText,
	antigravityOutputText,
	createdText,
	encodeContentToken,
	replacementText,
} from './transcript-content';
import {
	firstLine,
	lineCount,
	lineText,
	recordTime,
	settleUnresolvedSteps,
	TEXT_LIMITS,
	type TranscriptContext,
	type TranscriptReader,
} from './transcript-reader';

const ACTIONS: ReadonlyMap<string, ConversationToolAction> = new Map([
	['ask_question', 'other'],
	['edit_file', 'edit'],
	['invoke_subagent', 'subagent'],
	['manage_subagents', 'subagent'],
	['manage_task', 'other'],
	['read_file', 'read'],
	['run_command', 'run'],
	['schedule', 'other'],
	['search_web', 'web'],
	['send_message', 'subagent'],
	['swarm', 'subagent'],
	['update_steps', 'plan'],
	['write_file', 'create'],
]);

/** Where a tool's calls land, where that is not a step's line. */
const TOOL_LANDINGS: ReadonlyMap<string, RecordLanding> = new Map([
	['ask_question', 'question'],
	['invoke_subagent', 'subagent'],
	['swarm', 'subagent'],
	['update_steps', 'plan'],
]);

const STATUSES: ReadonlyMap<string, ConversationToolStatus> = new Map([
	['DONE', 'succeeded'],
	['ERROR', 'failed'],
	['INVALID', 'failed'],
	['RUNNING', 'background'],
]);

const optionalString = z.string().optional().catch(undefined);

const antigravityRecord = z.object({
	content: optionalString,
	created_at: optionalString,
	error: optionalString,
	media: z
		.array(z.object({ mime_type: optionalString, uri: optionalString }))
		.optional()
		.catch(undefined),
	status: optionalString,
	step_index: z.number(),
	thinking: optionalString,
	tool_calls: z
		.array(z.object({ args: z.unknown().optional(), name: z.string() }))
		.optional()
		.catch(undefined),
	type: z.string(),
});

type AntigravityRecord = z.infer<typeof antigravityRecord>;

const toolArguments = z.object({
	Action: optionalString,
	CommandLine: optionalString,
	Content: optionalString,
	Message: optionalString,
	Overwrite: z.boolean().optional().catch(undefined),
	Path: optionalString,
	Prompt: optionalString,
	Recipient: optionalString,
	Replacement: optionalString,
	Role: optionalString,
	Target: optionalString,
	TaskId: optionalString,
	TimerCondition: optionalString,
	TypeName: optionalString,
	query: optionalString,
	questions: z
		.array(z.object({ question: optionalString }))
		.optional()
		.catch(undefined),
});

type ToolArguments = z.infer<typeof toolArguments>;

/** The tail of a command's output where Antigravity says that it failed. */
const FAILED_COMMAND = /(?:exit code|Exit status) (\d+)/iu;
const EDITED_LINES = /\(\+(\d+)\/-(\d+) lines?\)/u;
const CREATED_AT = /^Created At: (.+)$/mu;
const COMPLETED_AT = /^Completed At: (.+)$/mu;

/** How long a step took, from the times Antigravity writes at the start of its output. */
function outputDuration(content: string): number | null {
	const head = content.slice(0, 200);
	const created = recordTime(CREATED_AT.exec(head)?.[1]?.trim());
	const completed = recordTime(COMPLETED_AT.exec(head)?.[1]?.trim());
	return created === null || completed === null ? null : Math.max(0, completed - created);
}

function toolSubject(args: ToolArguments): string | null {
	const subject =
		args.Path ??
		(args.CommandLine === undefined ? undefined : firstLine(args.CommandLine)) ??
		args.query ??
		args.Recipient ??
		args.questions?.[0]?.question ??
		(args.Prompt === undefined ? undefined : firstLine(args.Prompt)) ??
		args.TimerCondition ??
		(args.Action === undefined ? undefined : `${args.Action} ${args.TaskId ?? ''}`.trim());
	return subject === undefined || subject === '' ? null : subject;
}

/** A call whose result the record at a later step holds. */
interface PendingCall {
	readonly name: string;
	readonly step: DraftToolStep;
	readonly turn: DraftTurn;
}

/**
 * Antigravity's transcript of one conversation, numbered by step. The result of a response's i-th
 * call is the record at the response's step plus 1 plus i. A person's message starts a turn; a
 * response without calls ends it, and anything after starts a turn without a prompt, as a task
 * finishing wakes the Agent.
 */
export class AntigravityTranscript implements TranscriptReader {
	readonly #census = new RecordCensus();
	readonly #context: TranscriptContext;
	readonly #assembler = new ConversationAssembler();
	readonly #pending = new Map<number, PendingCall>();
	readonly #resolved = new Set<ConversationItem>();
	/** Turns whose last response made no call, which the Agent ended itself. */
	readonly #answered = new Set<DraftTurn>();
	#firstPrompt: string | null = null;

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
		const parsed = antigravityRecord.safeParse(value);
		if (!parsed.success) {
			this.#unrecognized(line, 'record', null, 'record');
			return;
		}
		const record = parsed.data;
		const time = recordTime(record.created_at);
		const id = String(line.start);
		switch (record.type) {
			case 'USER_INPUT':
				this.#census.count(record.type, 'message');
				this.#userInput(record, line, id, time);
				return;
			case 'PLANNER_RESPONSE':
				this.#response(record, line, id, time);
				return;
			case 'GENERIC':
				if (this.#result(record, line)) this.#census.count(record.type, 'details');
				else this.#unrecognized(line, 'GENERIC', time, 'record');
				return;
			case 'SYSTEM_MESSAGE': {
				this.#census.count(record.type, 'notice');
				const content = record.content ?? '';
				this.#assembler.add({
					id,
					kind: 'notice',
					text: lineText(
						line,
						antigravityMessageText(content),
						['content'],
						'agy-message',
						TEXT_LIMITS.notice,
					),
					time,
					topic: 'system',
				});
				return;
			}
			case 'ERROR_MESSAGE': {
				this.#census.count(record.type, 'error');
				const field = record.error === undefined ? 'content' : 'error';
				const text = record.error ?? record.content ?? '';
				this.#assembler.add({
					id,
					kind: 'error',
					text: lineText(line, text, [field], 'text', TEXT_LIMITS.notice),
					time,
				});
				return;
			}
			case 'CHECKPOINT': {
				this.#census.count(record.type, 'divider');
				const content = record.content ?? '';
				this.#assembler.separate({
					compaction: {
						summary:
							content === ''
								? null
								: lineText(line, content, ['content'], 'text', TEXT_LIMITS.summary),
						tokensAfter: null,
						tokensBefore: null,
						trigger: null,
					},
					id: `s${id}`,
					kind: 'separator',
					separator: 'compaction',
					time,
					turns: [],
				});
				return;
			}
			default:
				this.#unrecognized(line, record.type, time, 'record');
		}
	}

	finish(): AgentConversation {
		const entries = this.#assembler.finish((turn, last) => {
			const lastItem = turn.items.at(-1);
			if (lastItem?.kind === 'error') turn.ending = 'failed';
			else if (this.#answered.has(turn)) turn.ending = 'completed';
			else if (!last && turn.ending === 'unfinished') turn.ending = 'interrupted';
			settleUnresolvedSteps(turn, this.#resolved);
		});
		return {
			entries,
			id: this.#context.id ?? 'antigravity',
			source: 'antigravity',
			title: this.#context.title ?? this.#firstPrompt,
			truncatedStart: this.#context.partial,
			workspace: this.#context.workspace,
		};
	}

	census(): readonly CensusEntry[] {
		return this.#census.entries();
	}

	#unrecognized(
		line: JsonlLine,
		typeName: string,
		time: number | null,
		mode: 'line' | 'record',
	): void {
		this.#census.count(typeName, 'unrecognized');
		this.#assembler.unrecognized(
			{
				id: `u${String(line.start)}`,
				record: { token: encodeContentToken({ end: line.end, mode, path: [], start: line.start }) },
				typeName,
			},
			time,
		);
	}

	#userInput(record: AntigravityRecord, line: JsonlLine, id: string, time: number | null): void {
		const text = antigravityMessageText(record.content ?? '');
		this.#firstPrompt ??= text === '' ? null : firstLine(text).slice(0, 200);
		const images: ConversationImage[] = (record.media ?? []).map(
			({ mime_type: mediaType, uri }, index) => {
				const address = uri ?? '';
				if (address.startsWith('data:')) {
					const path = ['media', index, 'uri'];
					return {
						kind: 'content',
						mediaType: mediaType ?? 'image',
						reference: {
							token: encodeContentToken({ end: line.end, mode: 'text', path, start: line.start }),
						},
					};
				}
				return { kind: 'file', path: address.replace(/^file:\/\/\/?/u, '') };
			},
		);
		// A call whose result never came was cut short by the person's next message.
		const turn = this.#assembler.turn;
		if (turn !== null && [...this.#pending.values()].some((call) => call.turn === turn)) {
			turn.ending = 'interrupted';
		}
		this.#pending.clear();
		this.#assembler.start(
			`t${id}`,
			{
				id,
				images,
				kind: 'user-message',
				text: lineText(line, text, ['content'], 'agy-message', TEXT_LIMITS.prompt),
				time,
				via: 'typed',
			},
			time,
		);
	}

	#response(record: AntigravityRecord, line: JsonlLine, id: string, time: number | null): void {
		const assembler = this.#assembler;
		const thinking = record.thinking ?? '';
		if (thinking.trim() !== '') {
			this.#census.count(`${record.type}/thinking`, 'thinking');
			assembler.add({
				durationMs: null,
				id: `${id}.thinking`,
				kind: 'thinking',
				text: lineText(line, thinking, ['thinking'], 'text', TEXT_LIMITS.thinking),
				time,
			});
		}
		const content = record.content ?? '';
		if (content.trim() !== '') {
			this.#census.count(`${record.type}/content`, 'text');
			assembler.add({
				id: `${id}.message`,
				kind: 'assistant-message',
				role: null,
				text: lineText(line, content, ['content'], 'text', TEXT_LIMITS.reply),
				time,
			});
		}
		const calls = record.tool_calls ?? [];
		calls.forEach((call, index) => {
			this.#census.count(
				`${record.type}/tool_call/${call.name}`,
				TOOL_LANDINGS.get(call.name) ?? 'step',
			);
			const parsed = toolArguments.safeParse(call.args);
			const args: ToolArguments = parsed.success ? parsed.data : {};
			const argsPath = ['tool_calls', index, 'args'];
			const step = this.#step(call.name, args, `${id}.${String(index)}`, time);
			const json = call.args === undefined ? '' : JSON.stringify(call.args, null, 2);
			step.input = json === '' ? null : lineText(line, json, argsPath, 'json', TEXT_LIMITS.input);
			this.#change(step, call.name, args, line, argsPath);
			const turn = assembler.add(step);
			this.#pending.set(record.step_index + 1 + index, { name: call.name, step, turn });
		});
		const turn = assembler.turn;
		if (turn === null) return;
		if (calls.length === 0) {
			this.#answered.add(turn);
			turn.closed = true;
		} else {
			this.#answered.delete(turn);
		}
	}

	#step(name: string, args: ToolArguments, id: string, time: number | null): DraftToolStep {
		let action = ACTIONS.get(name) ?? 'other';
		if (name === 'write_file' && args.Overwrite === true) action = 'edit';
		const step: DraftToolStep = {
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
			subject: toolSubject(args),
			time,
			toolName: name,
		};
		if (action === 'run') {
			step.command = {
				commandLine: args.CommandLine ?? '',
				exitCode: null,
				workingDirectory: null,
			};
		}
		if (action === 'subagent') {
			step.subagent = {
				agentType: args.TypeName ?? args.Role ?? null,
				conversation: null,
				description:
					args.Prompt === undefined ? (args.Message ?? null) : firstLine(args.Prompt).slice(0, 200),
			};
		}
		if (action === 'plan') step.plan = [];
		return step;
	}

	/** The change an edit or a new file asks for, which its result confirms. */
	#change(
		step: DraftToolStep,
		name: string,
		args: ToolArguments,
		line: JsonlLine,
		argsPath: readonly (number | string)[],
	): void {
		const path = args.Path;
		if (path === undefined) return;
		if (name === 'edit_file' && args.Target !== undefined && args.Replacement !== undefined) {
			const diff = replacementText({ Replacement: args.Replacement, Target: args.Target });
			step.changes = [
				{
					added: lineCount(args.Replacement),
					change: 'edited',
					diff: lineText(line, diff, argsPath, 'replace', TEXT_LIMITS.diff),
					movedTo: null,
					path,
					removed: lineCount(args.Target),
				},
			];
			return;
		}
		if (name === 'write_file' && args.Content !== undefined) {
			const overwrite = args.Overwrite === true;
			step.changes = [
				{
					added: lineCount(args.Content),
					change: overwrite ? 'edited' : 'created',
					diff: lineText(
						line,
						createdText(args.Content),
						[...argsPath, 'Content'],
						'created',
						TEXT_LIMITS.diff,
					),
					movedTo: null,
					path,
					removed: overwrite ? null : 0,
				},
			];
		}
	}

	/** Applies a result to the call it answers; answers whether one was waiting for it. */
	#result(record: AntigravityRecord, line: JsonlLine): boolean {
		const call = this.#pending.get(record.step_index);
		if (call === undefined) return false;
		this.#pending.delete(record.step_index);
		const { name, step } = call;
		this.#resolved.add(step);
		const content = record.content ?? '';
		const shown = antigravityOutputText(content);
		let status = STATUSES.get(record.status ?? '') ?? 'unknown';
		const error = record.error;
		if (status === 'failed' && error !== undefined && error !== '') {
			step.output = lineText(line, error, ['error'], 'text', TEXT_LIMITS.output);
		} else {
			step.output =
				shown.trim() === ''
					? null
					: lineText(line, shown, ['content'], 'agy-output', TEXT_LIMITS.output);
		}
		step.durationMs = outputDuration(content);
		if (step.command !== null) {
			const failed = FAILED_COMMAND.exec(shown.slice(-300));
			const exitCode = failed === null ? null : Number(failed[1]);
			if (status === 'succeeded' && exitCode !== null && exitCode !== 0) status = 'failed';
			step.command = { ...step.command, exitCode };
		}
		if (name === 'edit_file' && status === 'succeeded') {
			const counts = EDITED_LINES.exec(shown);
			const change = step.changes[0];
			if (counts !== null && change !== undefined) {
				step.changes = [{ ...change, added: Number(counts[1]), removed: Number(counts[2]) }];
			}
		}
		step.status = status;
		return true;
	}
}
