import { z } from 'zod';

import { RecordCensus, type CensusEntry, type RecordLanding } from '../agent-conversation-coverage';
import {
	ownWords,
	type AgentConversation,
	type BackgroundTask,
	type ConversationFileChange,
	type ConversationImage,
	type ConversationItem,
	type ConversationLink,
	type ConversationNotice,
	type ConversationQuestion,
	type ConversationQuestionAnswer,
	type ConversationRequestRecord,
	type ConversationSubagentState,
	type ConversationTarget,
	type ConversationTaskReport,
	type ConversationText,
	type ConversationToolAction,
	type ConversationToolStatus,
	type ConversationUserMessage,
} from '../agent-conversation-model';
import { ConversationAssembler, type DraftToolStep, type DraftTurn } from './ConversationAssembler';
import { errorCause } from './errorCause';
import type { JsonlLine } from './jsonl-lines';
import {
	labelledOptions,
	OWN_AGENT,
	placeRequests,
	recordedAnswer,
	type QuestionCall,
	type QuestionsSettled,
} from './recorded-requests';
import {
	codexAgentMessage,
	createdText,
	diffCounts,
	encodeContentToken,
	inlineText,
	plainText,
	type TextLimits,
} from './transcript-content';
import {
	commandText,
	errorItem,
	firstLine,
	jsonOf,
	lineCount,
	lineText,
	noticeItem,
	leftTurnEnding,
	quietTurn,
	recordTime,
	settleUnresolvedSteps,
	startedSubagent,
	stepCommand,
	subagentOnItsWay,
	subagentStands,
	subagentWorks,
	TEXT_LIMITS,
	toolStep,
	userMessageItem as newUserMessage,
	type TranscriptContext,
	type TranscriptReader,
} from './transcript-reader';

/** Records that hold the session's settings and accounts, which no line shows, by where they land. */
const SETTINGS: ReadonlyMap<string, RecordLanding> = new Map([
	// What another Agent's message says shows from the message itself.
	['inter_agent_communication_metadata', 'duplicate'],
	['realtime_item', 'internal'],
	['retained_context', 'internal'],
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

/** What a call to another Agent or a wait does, by the call's name without its namespace. */
const AGENT_CALLS: ReadonlyMap<string, ConversationToolAction> = new Map([
	['close_agent', 'stop'],
	['followup_task', 'message'],
	['interrupt_agent', 'stop'],
	['send_message', 'message'],
	['spawn_agent', 'subagent'],
	['wait', 'wait'],
	['wait_agent', 'wait'],
]);

/** How a subagent stands after the activity Codex reports of it. */
const ACTIVITY_STATES: ReadonlyMap<string, ConversationSubagentState> = new Map([
	['completed', 'idle'],
	['interacted', 'running'],
	['interrupted', 'stopped'],
	['started', 'running'],
]);

/** How a subagent stands, by the status a wait on it reports. */
const AGENT_STATUSES: ReadonlyMap<string, ConversationSubagentState> = new Map([
	['completed', 'idle'],
	['errored', 'failed'],
	['failed', 'failed'],
	['interrupted', 'stopped'],
	['pending_init', 'starting'],
	['running', 'running'],
	['shutdown', 'stopped'],
]);

const GOAL_STATES: ReadonlyMap<string, NonNullable<ConversationNotice['goal']>> = new Map([
	['achieved', 'complete'],
	['active', 'active'],
	['complete', 'complete'],
	['completed', 'complete'],
	['paused', 'paused'],
]);

const optionalString = z.string().optional().catch(undefined);
const optionalNumber = z.number().optional().catch(undefined);

const codexLine = z.object({
	payload: z.unknown().optional(),
	timestamp: optionalString,
	type: z.string(),
});
const typedPayload = z.object({ type: z.string() });
const sessionMeta = z.object({
	cwd: optionalString,
	id: optionalString,
	parent_thread_id: optionalString,
	source: z.unknown().optional(),
	timestamp: optionalString,
});
/** Where a subagent's thread says the thread that started it is. */
const spawnSource = z.object({
	subagent: z.object({ thread_spawn: z.object({ parent_thread_id: z.string() }) }),
});
const goalEvent = z.object({ goal: z.unknown().optional() });
const goalValue = z.object({
	description: optionalString,
	objective: optionalString,
	status: optionalString,
	text: optionalString,
	title: optionalString,
});
const itemCompleted = z.object({
	completed_at_ms: optionalNumber,
	item: z.unknown().optional(),
	started_at_ms: optionalNumber,
	turn_id: z.string(),
});
const turnEvent = z.object({
	duration_ms: optionalNumber,
	error: z.object({ message: optionalString }).optional().catch(undefined),
	/** In seconds. */
	started_at: optionalNumber,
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
	delivery: optionalString,
	phase: optionalString,
	questions: z
		.array(
			z.object({
				options: z.array(z.string()).nullable().optional().catch(undefined),
				title: z.string(),
			}),
		)
		.optional()
		.catch(undefined),
});
/**
 * A person's message that answers questions the Agent asked without waiting, which Codex marks with
 * the question each answer is for.
 */
const QUESTION_REPLY =
	/^<send_user_message_question_reply>([\s\S]*)<\/send_user_message_question_reply>\s*$/u;
const questionReplies = z
	.array(z.object({ answer: z.string(), question: optionalString, questionItemId: z.string() }))
	.min(1);
/** Which question an answer is for: the call that asked it, then the question's place in the call. */
const questionItemId = z.tuple([z.string(), z.string(), z.number()]);
/** The questions `request_user_input` asks, which the Agent waits on. */
const waitingQuestions = z.object({
	questions: z
		.array(
			z.object({
				header: optionalString,
				id: z.string(),
				options: z.array(z.object({ description: optionalString, label: z.string() })).catch([]),
				question: z.string(),
			}),
		)
		.min(1),
});
/** The answers to `request_user_input`, by each question's id. */
const waitingAnswers = z.object({
	answers: z.record(z.string(), z.object({ answers: z.array(z.string()).catch([]) })),
});
/** What Codex returns for questions the person left without an answer. */
const ABORTED = /^aborted by user/u;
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
	process_id: optionalString,
	source: optionalString,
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
	model: optionalString,
	reasoning_effort: optionalString,
});
const extensionItem = z.object({
	action: z
		.object({
			queries: z.array(z.string()).nullable().optional().catch(undefined),
			query: z.string().nullable().optional().catch(undefined),
			type: optionalString,
			url: z.string().nullable().optional().catch(undefined),
		})
		.optional()
		.catch(undefined),
	durationMs: optionalNumber,
	failure: z.unknown().optional(),
	kind: optionalString,
	query: optionalString,
	result: optionalString,
	results: z.array(z.unknown()).optional().catch(undefined),
	revisedPrompt: optionalString,
	savedPath: optionalString,
	status: optionalString,
});
const webResult = z.object({ title: optionalString, url: z.string() });
const imageViewItem = z.object({ path: optionalString });
const collaborationItem = z.object({
	agents_states: z.record(z.string(), z.unknown()).optional().catch(undefined),
	receiver_thread_ids: z.array(z.string()).catch([]),
	status: optionalString,
	tool: optionalString,
});
const agentState = z.union([z.string(), z.object({ status: z.string() })]);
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
/** What Codex has its service encrypt, as what it tells its subagents. */
const ENCRYPTED = /^gAAAAA[\w-]+=*$/u;
const callArguments = z.object({
	chars: optionalString,
	cmd: optionalString,
	command: z
		.union([z.array(z.string()), z.string()])
		.optional()
		.catch(undefined),
	duration_ms: optionalNumber,
	message: optionalString,
	model: optionalString,
	reasoning_effort: optionalString,
	session_id: z.union([z.number(), z.string()]).optional().catch(undefined),
	target: optionalString,
	task_name: optionalString,
	workdir: optionalString,
});
type CallArguments = z.infer<typeof callArguments>;
const spawnOutput = z.object({ agent_path: optionalString, task_name: optionalString });
const outputMetadata = z.object({
	metadata: z.object({ exit_code: z.number() }).optional().catch(undefined),
	output: optionalString,
});

const STATUSES: ReadonlyMap<string, ConversationToolStatus> = new Map([
	['completed', 'succeeded'],
	['declined', 'denied'],
	['failed', 'failed'],
	['in_progress', 'running'],
	['interrupted', 'interrupted'],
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

/** A subagent's name from the path Codex gives it, as `/root/reviewer`. */
function agentName(path: string | undefined | null): string | null {
	if (path === undefined || path === null || path === '') return null;
	return path.slice(path.lastIndexOf('/') + 1) || path;
}

/** A call's arguments, which Codex records as JSON text. */
function callArgumentsOf(input: string): CallArguments {
	const parsed = callArguments.safeParse(jsonOf(input));
	return parsed.success ? parsed.data : {};
}

/** The questions a call that waits for them asks; null where its arguments name none. */
function waitingQuestionsOf(input: string): ConversationQuestion[] | null {
	const parsed = waitingQuestions.safeParse(jsonOf(input));
	if (!parsed.success) return null;
	return parsed.data.questions.map(({ header, id, options, question }) => ({
		allowsNote: false,
		allowsOther: true,
		header: header ?? null,
		id,
		multiple: false,
		options: options.map(({ description, label }, index) => ({
			description: description ?? null,
			id: String(index),
			label,
			preview: null,
			recommended: false,
		})),
		title: question,
	}));
}

/**
 * What became of the questions of a call that waited for them, as its output says: the answers by
 * each question's id, or none where the person left them unanswered. Any other output means the call
 * failed before anyone was asked.
 */
function waitingSettled(
	questions: readonly ConversationQuestion[],
	output: string,
): QuestionsSettled | 'failed' {
	const parsed = waitingAnswers.safeParse(jsonOf(output));
	if (parsed.success) {
		const answers = questions.flatMap((question) => {
			const given = parsed.data.answers[question.id]?.answers ?? [];
			return given.length === 0 ? [] : [recordedAnswer(question, given.join(', '), null)];
		});
		return { answers, note: null, outcome: 'answered' };
	}
	if (ABORTED.test(output)) return { answers: [], note: null, outcome: 'dismissed' };
	return 'failed';
}

/** A question the Agent asks without waiting for the answer, answered by option or in words. */
function askedQuestion(
	id: string,
	title: string,
	options: readonly string[] | null | undefined,
): ConversationQuestion {
	return {
		allowsNote: false,
		allowsOther: true,
		header: null,
		id,
		multiple: false,
		options: labelledOptions(options ?? []),
		title,
	};
}

/**
 * Thinking as Codex summarizes it: a summary that is only a bold heading has nothing more to read,
 * and shows as the heading.
 */
function thinkingSummary(text: string): { readonly heading: boolean; readonly text: string } {
	const heading = /^\*\*([^*\n]+)\*\*$/u.exec(text.trim())?.[1];
	return heading === undefined ? { heading: false, text } : { heading: true, text: heading.trim() };
}

/** What a goal says, and how it stands, where Codex names one. */
function goalOf(value: unknown): {
	readonly text: string;
	readonly state: ConversationNotice['goal'];
} | null {
	if (typeof value === 'string') return value.trim() === '' ? null : { state: null, text: value };
	const goal = goalValue.safeParse(value);
	if (!goal.success) return null;
	const { description, objective, status, text, title } = goal.data;
	const said = objective ?? text ?? title ?? description;
	if (said === undefined || said.trim() === '') return null;
	return { state: GOAL_STATES.get(status ?? '') ?? null, text: said };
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

/** The text of a call's argument, read on demand where it is long. */
type ArgumentText = (key: string, value: string | undefined) => ConversationText | null;

/** An item as the reader reads it: where it is, what it is, and where it lands by default. */
interface CodexItem {
	readonly elapsed: number | null;
	readonly id: string;
	/** Codex's id of the item, which a call it stands for shares. */
	readonly itemId: string;
	readonly landing: RecordLanding;
	readonly line: JsonlLine;
	readonly time: number | null;
	readonly turn: DraftTurn;
	readonly type: string;
	readonly value: unknown;
}

function thinkingItem(
	text: string,
	line: JsonlLine,
	path: readonly (number | string)[],
	id: string,
	time: number | null,
	durationMs: number | null,
): ConversationItem {
	if (text === '') return { durationMs, heading: false, id, kind: 'thinking', text: null, time };
	const summary = thinkingSummary(text);
	return {
		durationMs,
		heading: summary.heading,
		id,
		kind: 'thinking',
		text: summary.heading
			? inlineText(summary.text)
			: lineText(line, text, path, 'text', TEXT_LIMITS.thinking),
		time,
	};
}

/** A shell command the person ran themselves, with what it printed. */
function shellMessage(
	item: z.infer<typeof commandItem>,
	line: JsonlLine,
	id: string,
	time: number | null,
): ConversationUserMessage {
	const message = newUserMessage(id, time, inlineText(commandText(item.command)), 'shell');
	const output = item.aggregated_output ?? '';
	message.output =
		output === ''
			? null
			: lineText(line, output, [...ITEM_PATH, 'aggregated_output'], 'text', TEXT_LIMITS.output);
	return message;
}

/** A step of one of Codex's own tools: a web search or page, a wait, a made image, or another. */
function extensionStep(
	item: z.infer<typeof extensionItem>,
	line: JsonlLine,
	id: string,
	time: number | null,
): DraftToolStep {
	const kind = item.kind ?? 'Extension';
	switch (kind) {
		case 'web.search': {
			const action = item.action;
			const opens = action?.type === 'openPage' || action?.type === 'findInPage';
			const query = item.query ?? action?.query ?? action?.queries?.[0] ?? null;
			const url = action?.url ?? null;
			const subject = opens ? (url ?? query) : (query ?? url);
			const search = toolStep(id, time, 'web', kind, subject === '' ? null : subject);
			search.sources = (item.results ?? []).flatMap((entry) => {
				const result = webResult.safeParse(entry);
				return result.success ? [{ title: result.data.title ?? null, url: result.data.url }] : [];
			});
			if (opens && url !== null && search.sources.length === 0)
				search.sources = [{ title: null, url }];
			search.matches = item.results?.length ?? null;
			search.status = 'succeeded';
			return search;
		}
		case 'clock.sleep': {
			const wait = toolStep(id, time, 'wait', kind, null);
			wait.durationMs = item.durationMs ?? null;
			wait.status = 'succeeded';
			return wait;
		}
		case 'image_gen.generation': {
			const image = toolStep(id, time, 'image', kind, null);
			if (item.result !== undefined && item.result !== '') {
				const path = [...ITEM_PATH, 'result'];
				image.images = [
					{
						kind: 'content',
						mediaType: 'image/png',
						reference: {
							token: encodeContentToken({ end: line.end, mode: 'image', path, start: line.start }),
						},
					},
				];
			} else if (item.savedPath !== undefined) {
				image.images = [{ kind: 'file', path: item.savedPath }];
			}
			const failure = plainText(item.failure);
			if (item.status === 'failed' || failure !== '') {
				image.status = 'failed';
				image.failure = { httpStatus: null, reason: null, text: firstLine(failure) || null };
			} else {
				image.status = STATUSES.get(item.status ?? '') ?? 'succeeded';
			}
			return image;
		}
		default: {
			const other = toolStep(id, time, 'other', kind, null);
			other.durationMs = item.durationMs ?? null;
			other.status = 'succeeded';
			return other;
		}
	}
}

function mcpStep(
	item: z.infer<typeof mcpItem>,
	line: JsonlLine,
	id: string,
	time: number | null,
): DraftToolStep {
	const call = toolStep(id, time, 'mcp', item.tool ?? 'McpToolCall', null);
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
	/** Subagents' steps, by their thread's id, their path and their name. */
	readonly #subagentCards = new Map<string, DraftToolStep>();
	/** The turn that last set each subagent to work. */
	readonly #setToWork = new Map<DraftToolStep, DraftTurn | null>();
	/** What the Agent wrote to each running command, by the command's session, with the calls that wrote it. */
	readonly #stdin = new Map<
		string,
		{ readonly chars: string[]; readonly calls: DraftToolStep[] }
	>();
	/** The calls whose content a command's own step shows, which have no line of their own. */
	readonly #merged = new Set<DraftToolStep>();
	/** The calls that waited for the person's answers, which show as the record of what became of them. */
	readonly #questions = new Map<ConversationItem, QuestionCall>();
	/** The questions the Agent asked without waiting, by the call that asked them. */
	readonly #asked = new Map<string, readonly ConversationQuestion[]>();
	/** Whether what is read is a subagent's copy of what its parent's conversation had said. */
	#copied = false;
	#firstPrompt: string | null = null;
	#id: string | null = null;
	#parent: ConversationLink | null = null;
	/** When the conversation began. */
	#startedAt: number | null = null;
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
			this.#sessionMeta(payload);
			return;
		}
		if (this.#copied && !this.#startsOwnTurn(type, payload)) {
			this.#census.count(type, 'duplicate');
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

	/**
	 * What a record says of its conversation before anything else. A subagent's then goes on with what
	 * its parent's says of itself, and a copy of what the parent had said, which is not the subagent's.
	 */
	#sessionMeta(payload: unknown): void {
		const meta = sessionMeta.safeParse(payload);
		if (!meta.success) return;
		const { cwd, id, parent_thread_id: named, source, timestamp } = meta.data;
		if (this.#parent !== null && id !== undefined && id !== this.#id) {
			this.#copied = true;
			return;
		}
		this.#id ??= id ?? null;
		this.#startedAt ??= recordTime(timestamp);
		this.#workspace ??= localPath(cwd);
		const spawned = spawnSource.safeParse(source);
		const parent =
			named ?? (spawned.success ? spawned.data.subagent.thread_spawn.parent_thread_id : undefined);
		if (parent !== undefined) this.#parent ??= { id: parent };
	}

	/** Whether a record starts a turn of a subagent's own, which ends the copy before it. */
	#startsOwnTurn(type: string, payload: unknown): boolean {
		const typed = typedPayload.safeParse(payload);
		if (type !== 'event_msg' || !typed.success || typed.data.type !== 'task_started') return false;
		const event = turnEvent.safeParse(payload);
		this.#copied = event.success && this.#copiedTurn(event.data.started_at);
		return !this.#copied;
	}

	/** Whether a turn is one of the parent's, which began before the subagent did. */
	#copiedTurn(startedAt: number | undefined): boolean {
		return (
			this.#parent !== null &&
			this.#startedAt !== null &&
			startedAt !== undefined &&
			startedAt < Math.floor(this.#startedAt / 1000)
		);
	}

	finish(): AgentConversation {
		const fallback = this.#fallback;
		const { assembler } = fallback ?? this.#events;
		if (fallback === null) {
			// A call an item stands for shows as that item.
			for (const [callId, call] of this.#calls) {
				const turn = this.#callTurns.get(call);
				if (turn === undefined || !(this.#itemIds.has(callId) || this.#merged.has(call))) continue;
				turn.items = turn.items.filter((item) => item !== call);
			}
		}
		const entries = assembler.finish((turn, last) => {
			if (turn.ending === 'unfinished' && !last) {
				turn.ending = quietTurn(turn) ? 'completed' : leftTurnEnding(turn);
			}
			if (turn.ending === 'completed' && turn.items.at(-1)?.kind === 'error')
				turn.ending = 'failed';
			placeRequests(turn, this.#questions);
			settleUnresolvedSteps(turn, this.#resolved);
		});
		const census = new RecordCensus();
		census.add(this.#census.entries());
		census.add(this.#fallbackCensus.entries(), fallback === null ? 'duplicate' : null);
		for (const [callId, { landing, type }] of this.#callCensus) {
			const call = this.#calls.get(callId);
			let landed = landing;
			if (fallback === null && this.#itemIds.has(callId)) landed = 'duplicate';
			else if (call !== undefined && this.#merged.has(call)) landed = 'details';
			census.count(type, landed);
		}
		this.#finishedCensus = census.entries();
		return {
			background: this.#background(),
			context: null,
			entries,
			id: this.#id ?? this.#context.id ?? 'codex',
			lastStep: null,
			nextMessage: null,
			parent: this.#parent,
			pullRequest: null,
			source: 'codex',
			title: this.#context.title ?? (this.#context.partial ? null : this.#firstPrompt),
			truncatedStart: this.#context.partial,
			workspace: this.#workspace ?? this.#context.workspace,
		};
	}

	census(): readonly CensusEntry[] {
		return this.#finishedCensus;
	}

	/**
	 * The subagents whose cards say they work, which is all Codex records of what goes on in the
	 * background: it records a command only once the command ends. The rollout no longer tells of one
	 * once the turn that set it to work is over.
	 */
	#background(): readonly BackgroundTask[] {
		const open = this.#events.assembler.turn;
		return [...new Set(this.#subagentCards.values())].flatMap((card) => {
			const { subagent } = card;
			if (subagent === null || !subagentOnItsWay(subagent)) return [];
			const told = open !== null && !open.closed && this.#setToWork.get(card) === open;
			return [
				{
					canStop: false,
					conversation: subagent.conversation,
					description: null,
					endsAt: null,
					id: subagent.conversation?.id ?? card.id,
					kind: 'subagent',
					nextFireAt: null,
					startedAt: subagent.since ?? card.time,
					state: told ? 'running' : 'unknown',
					stepId: card.id,
					title: subagent.name ?? card.subject ?? '',
				},
			];
		});
	}

	#works(card: DraftToolStep, time: number | null): void {
		subagentWorks(card, time);
		this.#setToWork.set(card, this.#events.assembler.turn);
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
			origin: null,
			separator: 'compaction',
			settings: [],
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
			if (this.#copiedTurn(event.data.started_at)) {
				this.#census.count(`event_msg/${kind}`, 'duplicate');
				return;
			}
			this.#census.count(`event_msg/${kind}`, 'fold');
			for (const assembly of this.#assemblies()) {
				const turn = this.#turnOf(assembly, event.data.turn_id, id, time);
				if (kind === 'task_started') continue;
				const message = event.data.error?.message;
				if (message !== undefined) {
					const cause = errorCause(message);
					assembly.assembler.add(errorItem(String(line.start), time, inlineText(message), cause));
				}
				const ended = assembly.assembler.turn ?? turn;
				if (kind === 'turn_aborted') ended.ending = 'interrupted';
				else ended.ending = message === undefined ? 'completed' : 'failed';
				ended.durationMs = event.data.duration_ms ?? ended.durationMs;
				ended.closed = true;
			}
			return;
		}
		if (kind === 'thread_goal_updated') {
			this.#census.count(`event_msg/${kind}`, 'notice');
			const event = goalEvent.safeParse(payload);
			const goal = event.success ? goalOf(event.data.goal) : null;
			if (goal === null) return;
			const notice = noticeItem(String(line.start), time, 'goal', inlineText(goal.text), {
				goal: goal.state,
			});
			for (const { assembler } of this.#assemblies()) assembler.add(notice);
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
		const read =
			landing === undefined
				? null
				: this.#readItem({ elapsed, id, itemId, landing, line, time, turn, type, value }, add);
		if (read !== null) {
			this.#census.count(`item/${type}`, read);
			return;
		}
		this.#unrecognized(line, `item/${type}`, time, 'record');
	}

	/**
	 * Reads an item of a type the reader knows; answers where it lands, or null where it did not read
	 * as its type says.
	 */
	#readItem(item: CodexItem, add: (item: ConversationItem) => void): RecordLanding | null {
		const { elapsed, id, itemId, landing, line, time, turn, type, value } = item;
		switch (type) {
			case 'UserMessage': {
				const reply = this.#questionReply(value, id, time);
				if (reply !== null) {
					add(reply);
					return 'question';
				}
				const message = this.#userMessage(value, line, id, time);
				if (message === null) return null;
				this.#place(message, turn, add);
				return landing;
			}
			case 'AgentMessage': {
				const parsed = agentMessageItem.safeParse(value);
				if (!parsed.success) return null;
				const asked = parsed.data.questions ?? [];
				if (asked.length > 0) {
					// The message is the questions, which show as what the Agent asked.
					const questions = asked.map(({ options, title }, index) =>
						askedQuestion(String(index), title, options),
					);
					this.#asked.set(itemId, questions);
					add({ id, kind: 'asked', questions, time });
					return 'question';
				}
				const text = blockTexts(parsed.data.content);
				if (text.trim() === '') return landing;
				let role: 'answer' | 'commentary' | 'note' = 'answer';
				if (parsed.data.delivery === 'async') role = 'note';
				else if (parsed.data.phase === 'commentary') role = 'commentary';
				add({
					id,
					kind: 'assistant-message',
					role,
					text: lineText(line, text, [...ITEM_PATH, 'content'], 'text', TEXT_LIMITS.reply),
					time,
					writing: false,
				});
				return landing;
			}
			case 'Reasoning': {
				const parsed = reasoningItem.safeParse(value);
				if (!parsed.success) return null;
				const summary = blockTexts(parsed.data.summary_text);
				const field = summary === '' ? 'raw_content' : 'summary_text';
				const text = summary === '' ? blockTexts(parsed.data.raw_content) : summary;
				add(thinkingItem(text, line, [...ITEM_PATH, field], id, time, elapsed));
				return landing;
			}
			case 'CommandExecution': {
				const parsed = commandItem.safeParse(value);
				if (!parsed.success) return null;
				if (parsed.data.source === 'user_shell') {
					this.#place(shellMessage(parsed.data, line, id, time), turn, add);
					return 'message';
				}
				add(this.#command(parsed.data, line, id, time));
				return landing;
			}
			case 'FileChange': {
				const parsed = fileChangeItem.safeParse(value);
				if (!parsed.success) return null;
				add(this.#fileChange(parsed.data, line, id, time));
				return landing;
			}
			case 'SubAgentActivity': {
				const parsed = subagentItem.safeParse(value);
				if (!parsed.success) return null;
				const activity = this.#activity(parsed.data, itemId, id, time);
				if (activity !== null) add(activity);
				return landing;
			}
			case 'Extension': {
				const parsed = extensionItem.safeParse(value);
				if (!parsed.success) return null;
				add(extensionStep(parsed.data, line, id, time));
				return landing;
			}
			case 'ContextCompaction':
				this.#separate(this.#events, line, time);
				return landing;
			case 'ImageView': {
				const parsed = imageViewItem.safeParse(value);
				if (!parsed.success) return null;
				const { path } = parsed.data;
				const view = toolStep(id, time, 'read', type, path ?? null);
				if (path !== undefined) view.images = [{ kind: 'file', path }];
				view.status = 'succeeded';
				add(view);
				return landing;
			}
			case 'CollabAgentToolCall': {
				const parsed = collaborationItem.safeParse(value);
				if (!parsed.success) return null;
				const call = this.#collaboration(parsed.data, itemId, id, time);
				if (call !== null) {
					if (call.subagent === null) call.durationMs = elapsed;
					add(call);
				}
				return landing;
			}
			case 'McpToolCall': {
				const parsed = mcpItem.safeParse(value);
				if (!parsed.success) return null;
				add(mcpStep(parsed.data, line, id, time));
				return landing;
			}
			case 'FunctionCallOutput': {
				const parsed = namedOutput.safeParse(value);
				if (!parsed.success) return null;
				add(this.#namedOutput(parsed.data, line, [...ITEM_PATH, 'output'], id, time));
				return landing;
			}
			case 'Plan': {
				const parsed = planItem.safeParse(value);
				if (!parsed.success) return null;
				add({
					asked: false,
					id,
					kind: 'plan',
					name: null,
					path: null,
					review: null,
					text: lineText(line, parsed.data.text, [...ITEM_PATH, 'text'], 'text', TEXT_LIMITS.reply),
					time,
				});
				return landing;
			}
			default:
				return null;
		}
	}

	/** Puts a person's message where it belongs: as the turn's prompt, or within it as they sent it. */
	#place(
		message: ConversationUserMessage,
		turn: DraftTurn,
		add: (item: ConversationItem) => void,
	): void {
		if (turn.prompt === null && turn.items.length === 0 && !turn.continued) {
			turn.prompt = message;
		} else {
			add(message.via === 'typed' ? { ...message, via: 'queued' } : message);
		}
	}

	/** The step a subagent's card stands on, by its thread's id, its path or its name. */
	#card(key: string | null | undefined): DraftToolStep | undefined {
		if (key === undefined || key === null || key === '') return undefined;
		return this.#subagentCards.get(key) ?? this.#subagentCards.get(agentName(key) ?? key);
	}

	#register(card: DraftToolStep, thread: string | undefined, path: string | undefined): void {
		if (thread !== undefined) this.#subagentCards.set(thread, card);
		if (path === undefined) return;
		this.#subagentCards.set(path, card);
		const name = agentName(path);
		if (name !== null) this.#subagentCards.set(name, card);
	}

	/**
	 * What Codex reports a subagent doing: the card of the call that started it takes the report, and
	 * a subagent without one gets a card of its own.
	 */
	#activity(
		item: z.infer<typeof subagentItem>,
		itemId: string,
		id: string,
		time: number | null,
	): DraftToolStep | null {
		const { agent_path: path, agent_thread_id: thread, kind, model } = item;
		const effort = item.reasoning_effort ?? null;
		// A message that gives it no task waits until it works again.
		const queued = kind === 'interacted' && this.#calls.get(itemId)?.message?.task === false;
		const state = queued ? undefined : ACTIVITY_STATES.get(kind ?? '');
		const conversation = thread === undefined ? null : { id: thread };
		const card = this.#card(thread) ?? this.#card(path);
		const subagent = card?.subagent;
		if (card !== undefined && subagent !== undefined && subagent !== null) {
			// The card stands for the subagent: its activity only says how it stands.
			this.#itemIds.delete(itemId);
			card.subagent = {
				...subagent,
				conversation: conversation ?? subagent.conversation,
				effort: subagent.effort ?? effort,
				model: subagent.model ?? model ?? null,
			};
			if (state === 'running') this.#works(card, time);
			else if (state !== undefined) subagentStands(card, state, time);
			this.#register(card, thread, path);
			return null;
		}
		const activity = toolStep(id, time, 'subagent', 'SubAgentActivity', agentName(path));
		activity.subagent = startedSubagent(agentName(path), {
			conversation,
			effort,
			model: model ?? null,
		});
		activity.status = 'succeeded';
		if (state === undefined || state === 'running') this.#works(activity, time);
		else subagentStands(activity, state, time);
		this.#register(activity, thread, path);
		return activity;
	}

	/** A call between Agents, which settles how the subagents it names stand. */
	#collaboration(
		item: z.infer<typeof collaborationItem>,
		itemId: string,
		id: string,
		time: number | null,
	): DraftToolStep | null {
		for (const [thread, value] of Object.entries(item.agents_states ?? {})) {
			const reported = agentState.safeParse(value);
			if (!reported.success) continue;
			const status = typeof reported.data === 'string' ? reported.data : reported.data.status;
			const state = AGENT_STATUSES.get(status);
			const card = this.#card(thread);
			if (state !== undefined && card !== undefined) subagentStands(card, state, time);
		}
		const tool = item.tool ?? 'CollabAgentToolCall';
		const action = AGENT_CALLS.get(tool) ?? 'other';
		const thread = item.receiver_thread_ids[0];
		const card = this.#card(thread);
		if (action === 'subagent' && card !== undefined) {
			// The card of the call that started the subagent stands for it.
			this.#itemIds.delete(itemId);
			return null;
		}
		const call = toolStep(id, time, action, tool, null);
		if (action === 'subagent') {
			call.subagent = startedSubagent(null, {
				conversation: thread === undefined ? null : { id: thread },
			});
			this.#works(call, time);
			this.#register(call, thread, undefined);
		} else if (thread !== undefined) {
			call.target = { id: thread, kind: 'subagent', name: card?.subagent?.name ?? null };
		}
		call.status = STATUSES.get(item.status ?? '') ?? 'unknown';
		return call;
	}

	/**
	 * The record of the person's answers to questions the Agent asked without waiting, where Codex
	 * marks their message as answering them; null for any other message. Each answer is for the
	 * question its mark names, as the Agent asked it, or as the mark words it where the question was
	 * asked in another conversation.
	 */
	#questionReply(
		value: unknown,
		id: string,
		time: number | null,
	): ConversationRequestRecord | null {
		const parsed = userMessageItem.safeParse(value);
		if (!parsed.success) return null;
		const marked = QUESTION_REPLY.exec(blockTexts(parsed.data.content))?.[1];
		const replies = marked === undefined ? null : questionReplies.safeParse(jsonOf(marked));
		if (replies === null || !replies.success) return null;
		const questions: ConversationQuestion[] = [];
		const answers: ConversationQuestionAnswer[] = [];
		replies.data.forEach(({ answer, question: words, questionItemId: mark }, index) => {
			const named = questionItemId.safeParse(jsonOf(mark));
			const asked = named.success ? this.#asked.get(named.data[1])?.[named.data[2]] : undefined;
			const question =
				asked === undefined
					? askedQuestion(String(index), words ?? '', null)
					: { ...asked, id: String(index) };
			questions.push(question);
			answers.push(recordedAnswer(question, answer, null));
		});
		return {
			blocking: false,
			id,
			kind: 'request',
			origin: OWN_AGENT,
			outcome: 'answered',
			request: { answers, kind: 'questions', note: null, questions },
			time,
		};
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
						token: encodeContentToken({ end: line.end, mode: 'image', path, start: line.start }),
					},
				});
				return;
			}
			const text = textBlock.safeParse(block);
			if (text.success) texts.push(text.data.text);
		});
		const text = texts.join('\n');
		this.#firstPrompt ??= text === '' ? null : firstLine(ownWords(text)).slice(0, 200);
		const shown = lineText(line, text, [...ITEM_PATH, 'content'], 'text', TEXT_LIMITS.prompt);
		return newUserMessage(id, time, shown, 'typed', images);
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
		const command = toolStep(id, time, action, 'CommandExecution', subject);
		const exitCode = item.exit_code ?? null;
		let status = STATUSES.get(item.status ?? '') ?? 'unknown';
		if (status === 'succeeded' && exitCode !== null && exitCode !== 0) status = 'failed';
		command.status = status;
		const stdin = item.process_id === undefined ? undefined : this.#stdin.get(item.process_id);
		command.command = {
			...stepCommand(commandLine, localPath(item.cwd)),
			exitCode,
			stdin: stdin?.chars ?? [],
		};
		for (const call of stdin?.calls ?? []) this.#merged.add(call);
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
		const fileStep = toolStep(id, time, action, 'FileChange', changes[0]?.path ?? null);
		fileStep.changes = changes;
		fileStep.status = STATUSES.get(item.status ?? '') ?? 'unknown';
		return fileStep;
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
				fallback.assembler.add(thinkingItem(text, line, ['payload', 'summary'], id, time, null));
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
					this.#callOutput(parsed.data, line, time);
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
				this.#census.count(type, this.#agentMessage(parsed.data, line, id, time));
				return;
			}
			default:
				break;
		}
		this.#unrecognized(line, `response_item/${kind}`, time, 'record');
	}

	/**
	 * What one Agent told another, which never shows as the person's: what opens a subagent's
	 * conversation is the task it was given, and anything else a line where the Agent took it. What a
	 * subagent answered once its task was done goes on its card too.
	 */
	#agentMessage(
		{ author, content, recipient }: z.infer<typeof agentMessage>,
		line: JsonlLine,
		id: string,
		time: number | null,
	): RecordLanding {
		const { content: said, type } = codexAgentMessage(blockTexts(content));
		const text = (limits: TextLimits): ConversationText =>
			lineText(line, said, ['payload', 'content'], 'codex-message', limits);
		const parent = this.#parent;
		if (type === 'NEW_TASK' && parent !== null && this.#opens()) {
			this.#firstPrompt ??= said === '' ? null : firstLine(said).slice(0, 200);
			const task = newUserMessage(id, time, text(TEXT_LIMITS.prompt), 'typed');
			for (const { assembler } of this.#assemblies()) {
				assembler.open(`t${id}`, time).prompt = task;
			}
			return 'message';
		}
		const result = said === '' ? null : text(TEXT_LIMITS.reply);
		const card = this.#card(author);
		const subagent = card?.subagent ?? null;
		if (card !== undefined && subagent !== null && type === 'FINAL_ANSWER') {
			card.subagent = { ...subagent, result: result ?? subagent.result };
		}
		const name = agentName(author);
		// A parent's path is the start of its subagents'.
		const fromParent =
			parent !== null && `${author ?? ''}/${agentName(recipient) ?? ''}` === recipient;
		const task: ConversationTaskReport = {
			command: null,
			exitCode: null,
			result,
			state: null,
			target: fromParent
				? { id: parent.id, kind: 'main', name: null }
				: {
						id: subagent?.conversation?.id ?? null,
						kind: 'subagent',
						name: subagent?.name ?? name,
					},
		};
		const notice = noticeItem(id, time, 'message', text(TEXT_LIMITS.notice), { task });
		for (const { assembler } of this.#assemblies()) assembler.add(notice);
		return 'trigger';
	}

	/** Whether nothing was read of the conversation yet but the start of its first turn. */
	#opens(): boolean {
		const { entries, items, turn } = this.#events.assembler.mark();
		return !this.#context.partial && entries <= 1 && items === 0 && (turn?.prompt ?? null) === null;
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
			this.#firstPrompt ??= firstLine(ownWords(text)).slice(0, 200);
			const shown = lineText(line, text, ['payload', 'content'], 'text', TEXT_LIMITS.prompt);
			const prompt = newUserMessage(id, time, shown, 'typed');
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
			writing: false,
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
		const bare = name.slice(name.lastIndexOf('.') + 1);
		const landing = CALL_LANDINGS.get(bare) ?? 'step';
		const argument: ArgumentText = (key, value) => {
			if (value === undefined || value.trim() === '') return null;
			if (ENCRYPTED.test(value)) return inlineText('');
			return lineText(line, value, ['payload', field, key], 'json-field', TEXT_LIMITS.reply);
		};
		const waiting = bare === 'request_user_input' ? waitingQuestionsOf(input) : null;
		const make = (): DraftToolStep => {
			const call = this.#callStep(name, input, id, time, argument);
			call.input =
				input === '' ? null : lineText(line, input, ['payload', field], 'text', TEXT_LIMITS.input);
			if (waiting !== null) {
				this.#questions.set(call, {
					blocking: true,
					questions: waiting,
					settled: null,
					step: call,
				});
			}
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
		if (name.endsWith('write_stdin')) this.#writeStdin(call, input);
	}

	/**
	 * Keeps what the Agent wrote to a running command for the command's own step, which Codex records
	 * once the command ends.
	 */
	#writeStdin(call: DraftToolStep, input: string): void {
		const { chars, session_id: session } = callArgumentsOf(input);
		if (session === undefined) return;
		const key = String(session);
		const written = this.#stdin.get(key) ?? { calls: [], chars: [] };
		if (chars !== undefined && chars !== '') written.chars.push(chars);
		written.calls.push(call);
		this.#stdin.set(key, written);
	}

	#callStep(
		name: string,
		input: string,
		id: string,
		time: number | null,
		argument: ArgumentText,
	): DraftToolStep {
		const bare = name.slice(name.lastIndexOf('.') + 1);
		const args = callArgumentsOf(input);
		if (bare === 'shell' || bare === 'exec_command' || bare === 'local_shell') {
			const command = args.command ?? args.cmd ?? '';
			const commandLine = typeof command === 'string' ? command : commandText(command);
			const run = toolStep(id, time, 'run', name, firstLine(commandLine));
			run.command = stepCommand(commandLine, localPath(args.workdir));
			return run;
		}
		if (bare === 'apply_patch') return toolStep(id, time, 'edit', name, null);
		if (bare === 'update_plan') return toolStep(id, time, 'plan', name, null);
		if (bare === 'request_user_input') return toolStep(id, time, 'ask', name, null);
		const action = AGENT_CALLS.get(bare);
		if (action === undefined) return toolStep(id, time, 'other', name, null);
		const target = args.target ?? null;
		const card = this.#card(target);
		const call = toolStep(id, time, action, name, agentName(target));
		switch (bare) {
			case 'spawn_agent':
				call.subject = agentName(args.task_name);
				call.subagent = startedSubagent(agentName(args.task_name), {
					effort: args.reasoning_effort ?? null,
					model: args.model ?? null,
					since: time,
					task: argument('message', args.message),
				});
				this.#register(call, undefined, args.task_name);
				break;
			case 'followup_task':
			case 'send_message': {
				const text = argument('message', args.message);
				call.message = text === null ? null : { task: bare === 'followup_task', text };
				call.target = this.#subagentTarget(card, target);
				break;
			}
			case 'close_agent':
			case 'interrupt_agent':
				call.target = this.#subagentTarget(card, target);
				break;
			default:
				if (target !== null) call.target = this.#subagentTarget(card, target);
				break;
		}
		return call;
	}

	#subagentTarget(card: DraftToolStep | undefined, target: string | null): ConversationTarget {
		return {
			id: card?.subagent?.conversation?.id ?? null,
			kind: 'subagent',
			name: card?.subagent?.name ?? agentName(target),
		};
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
		const call = this.#callStep(name, '', id, time, () => null);
		const text = plainText(output.output);
		call.output = text === '' ? null : lineText(line, text, outputPath, 'text', TEXT_LIMITS.output);
		call.status = 'succeeded';
		this.#resolved.add(call);
		return call;
	}

	#callOutput(output: z.infer<typeof callOutput>, line: JsonlLine, time: number | null): void {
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
			const asked = this.#questions.get(call);
			if (asked !== undefined) asked.settled = waitingSettled(asked.questions, text);
			if (call.command !== null) call.command = { ...call.command, exitCode };
			if (call.subagent === null) {
				if (call.time !== null && time !== null) call.durationMs = Math.max(0, time - call.time);
			} else {
				// A started subagent is known by the path Codex gave it.
				let spawned: unknown = null;
				try {
					spawned = JSON.parse(shown);
				} catch {
					spawned = null;
				}
				const named = spawnOutput.safeParse(spawned);
				if (named.success)
					this.#register(call, undefined, named.data.agent_path ?? named.data.task_name);
			}
		};
		apply(this.#calls.get(output.call_id));
		apply(this.#fallbackCalls.get(output.call_id));
	}
}
