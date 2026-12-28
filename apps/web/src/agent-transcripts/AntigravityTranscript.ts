import { z } from 'zod';

import { RecordCensus, type CensusEntry, type RecordLanding } from '../agent-conversation-coverage';
import {
	endsAtRefusal,
	ownWords,
	type AgentConversation,
	type ConversationContextSize,
	type ConversationImage,
	type ConversationItem,
	type ConversationLink,
	type ConversationNotice,
	type ConversationPlanEntry,
	type ConversationQuestion,
	type ConversationQuestionAnswer,
	type ConversationSubagent,
	type ConversationSubagentState,
	type ConversationTarget,
	type ConversationTaskReport,
	type ConversationText,
	type ConversationToolAction,
	type ConversationToolStatus,
} from '../agent-conversation-model';
import { antigravityError } from './antigravityError';
import { BackgroundTasks } from './BackgroundTasks';
import {
	ConversationAssembler,
	type AssemblerMark,
	type DraftToolStep,
	type DraftTurn,
} from './ConversationAssembler';
import { forkedFrom } from './fork-line';
import type { JsonlLine } from './jsonl-lines';
import {
	labelledOptions,
	placeRequests,
	recordedAnswer,
	type QuestionCall,
	type QuestionsSettled,
} from './recorded-requests';
import { ReviewedPlans, type TextEdit, type WrittenDocument } from './ReviewedPlans';
import {
	antigravityAnswerText,
	antigravityCommand,
	antigravityCommandOutput,
	antigravityHandedOn,
	antigravityMessageText,
	antigravityPlanned,
	antigravityOutputText,
	createdText,
	diffCounts,
	editText,
	encodeContentToken,
	encodePartToken,
	inlineText,
	type AntigravityHandedOn,
	type TextLimits,
} from './transcript-content';
import {
	errorItem,
	firstLine,
	jsonOf,
	lineCount,
	lineText,
	noticeItem,
	recordTime,
	leftTurnEnding,
	settleUnresolvedSteps,
	startedSubagent,
	stepCommand,
	subagentOnItsWay,
	subagentStands,
	subagentWorkedUntil,
	subagentWorks,
	taskCommand,
	TEXT_LIMITS,
	toolStep,
	userMessageItem,
	type TranscriptContext,
	type TranscriptEnd,
	type TranscriptReader,
} from './transcript-reader';

/** The call that stands for every tool of an MCP server, which its arguments name. */
const MCP_CALL = 'call_mcp_tool';

const ACTIONS: ReadonlyMap<string, ConversationToolAction> = new Map([
	['ask_question', 'ask'],
	[MCP_CALL, 'mcp'],
	['edit_file', 'edit'],
	['invoke_subagent', 'subagent'],
	['manage_subagents', 'stop'],
	['manage_task', 'other'],
	['read_file', 'read'],
	['run_command', 'run'],
	['schedule', 'schedule'],
	['search_web', 'web'],
	['send_message', 'message'],
	['swarm', 'subagent'],
	['update_steps', 'plan'],
	['write_file', 'create'],
]);

/** The calls that write a file or change one. */
const WRITES: ReadonlySet<string> = new Set(['edit_file', 'write_file']);

/**
 * A document in the conversation's own folder, where Antigravity CLI keeps what the Agent writes for
 * the person rather than into their project.
 */
const OWN_DOCUMENT = /[\\/]\.gemini[\\/]antigravity[^\\/]*[\\/]brain[\\/][^\\/]+[\\/][^\\/]+$/iu;

/** Calls that only look up what the Agent has, which no line shows, by their action. */
const LOOKUPS: ReadonlySet<string> = new Set([
	'manage_subagents:list',
	'manage_subagents:list_peers',
	'manage_task:list',
]);

/** Where a tool's calls land, where that is not a step's line. */
const TOOL_LANDINGS: ReadonlyMap<string, RecordLanding> = new Map([
	['ask_question', 'question'],
	['invoke_subagent', 'subagent'],
	['swarm', 'subagent'],
	['update_steps', 'plan'],
]);

const STATUSES: ReadonlyMap<string, ConversationToolStatus> = new Map([
	// The person stopped the turn while the step went on, or Antigravity itself ended meanwhile.
	['CANCELED', 'interrupted'],
	['DONE', 'succeeded'],
	['ERROR', 'failed'],
	['INVALID', 'failed'],
	['RUNNING', 'background'],
]);

/** How a step of the list the Agent keeps while it works stands, by the word it uses. */
const PLAN_STATUSES: ReadonlyMap<string, ConversationPlanEntry['status']> = new Map([
	['done', 'completed'],
	['failed', 'failed'],
	['in_progress', 'in-progress'],
	['skipped', 'skipped'],
]);

/** What the list of the Agent's subagents says one does, by the word it uses. */
const SUBAGENT_STATES: ReadonlyMap<string, ConversationSubagentState> = new Map([
	['errored', 'failed'],
	['idle', 'idle'],
	['running', 'running'],
	// It waits for the subagents it started itself.
	['waiting_for_dependents', 'running'],
	// What it asks shows as a request, and nothing here says when the person has answered it.
	['waiting_for_input', 'running'],
]);

const optionalString = z.string().optional().catch(undefined);

const optionalTokens = z.number().nonnegative().optional().catch(undefined);

const antigravityRecord = z.object({
	/** With the two after it, what the model counted for an answer: the prompt's part it still had... */
	cache_read_tokens: optionalTokens,
	content: optionalString,
	created_at: optionalString,
	error: optionalString,
	/** ...the rest of the prompt... */
	input_tokens: optionalTokens,
	media: z
		.array(z.object({ mime_type: optionalString, uri: optionalString }))
		.optional()
		.catch(undefined),
	/** ...and the answer itself. */
	output_tokens: optionalTokens,
	status: optionalString,
	step_index: z.number(),
	thinking: optionalString,
	truncated_fields: z.array(z.string()).optional().catch(undefined),
	tool_calls: z
		.array(z.object({ args: z.unknown().optional(), name: z.string() }))
		.optional()
		.catch(undefined),
	type: z.string(),
});

type AntigravityRecord = z.infer<typeof antigravityRecord>;

/** A number Antigravity writes as a number or as its digits. */
const optionalCount = z
	.union([z.number(), z.string().regex(/^\d+$/u).transform(Number)])
	.optional()
	.catch(undefined);

const toolArguments = z.object({
	Action: optionalString,
	/** Whether a file that is written keeps what it holds, before what the call adds to its end. */
	Append: z.boolean().optional().catch(undefined),
	/** What a tool of an MCP server is called with. */
	Arguments: z.unknown().optional(),
	/** What the Agent says of a document it writes for the person, as a plan. */
	ArtifactMetadata: z
		.object({ RequestFeedback: z.boolean().optional().catch(undefined) })
		.optional()
		.catch(undefined),
	CommandLine: optionalString,
	Content: optionalString,
	ConversationIds: z.unknown().optional(),
	CronExpression: optionalString,
	DurationSeconds: optionalCount,
	/** Several places of a file to change at once, instead of `Target` and `Replacement`. */
	Edits: z
		.array(z.object({ Replacement: z.string(), Target: z.string() }))
		.optional()
		.catch(undefined),
	EndLine: optionalCount,
	MaxIterations: optionalCount,
	Message: optionalString,
	Model: optionalString,
	Overwrite: z.boolean().optional().catch(undefined),
	Path: optionalString,
	Prompt: optionalString,
	Recipient: optionalString,
	Replacement: optionalString,
	Role: optionalString,
	ServerName: optionalString,
	StartLine: optionalCount,
	Target: optionalString,
	TaskId: optionalString,
	TimerCondition: optionalString,
	ToolName: optionalString,
	TypeName: optionalString,
	WaitMsBeforeAsync: optionalCount,
	domain: optionalString,
	query: optionalString,
	questions: z
		.array(
			z.object({
				is_multi_select: z.boolean().optional().catch(undefined),
				options: z.array(z.string()).optional().catch(undefined),
				question: optionalString,
			}),
		)
		.optional()
		.catch(undefined),
	steps: z
		.array(z.object({ status: z.string(), title: z.string() }))
		.optional()
		.catch(undefined),
	/** What a command does in a few words, which Antigravity gives every command it runs. */
	toolSummary: optionalString,
});

type ToolArguments = z.infer<typeof toolArguments>;

/**
 * What a call that writes a file makes of it: a document for the person that waits for their review,
 * one the Agent says needs no answer, or null for a file of any other kind. Antigravity CLI lists each
 * document in the conversation's own folder for review, whatever the Agent says of it, or whether it
 * says anything.
 */
function documentIn({ ArtifactMetadata, Path }: ToolArguments): WrittenDocument | null {
	if (Path === undefined || !/\.md$/iu.test(Path)) return null;
	if (ArtifactMetadata === undefined && !OWN_DOCUMENT.test(Path)) return null;
	return ArtifactMetadata?.RequestFeedback === false ? 'informs' : 'asks';
}

/** What a call to edit a file asks to change in it, one place or several; none where it names none. */
function askedEdits(args: ToolArguments): readonly TextEdit[] {
	if (args.Edits !== undefined && args.Edits.length > 0) {
		return args.Edits.map(({ Replacement, Target }) => ({
			replacement: Replacement,
			target: Target,
		}));
	}
	const { Replacement: replacement, Target: target } = args;
	return replacement === undefined || target === undefined ? [] : [{ replacement, target }];
}

const listedSubagents = z.array(
	z.object({ conversationId: z.string(), state: z.string(), stateDetail: optionalString }),
);

/** The tail of a command's output where Antigravity says that it failed. */
const FAILED_COMMAND = /(?:exit code|Exit status) (\d+)/iu;
const EDITED_LINES = /\(\+(\d+)\/-(\d+) lines?\)/u;
const CREATED_AT = /^Created At: (.+)$/mu;
const COMPLETED_AT = /^Completed At: (.+)$/mu;
/** A line of the person's answers to `ask_question`, by the question's number from 1. */
const ANSWER_LINE = /^A(\d+): (.*)$/gmu;
/** What Antigravity writes for a question the person passed over. */
const SKIPPED = 'User Skipped';
const CONVERSATION_ID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
/** Another Agent, as a message it sends names it: by its conversation's id. */
const AGENT_SENDER = new RegExp(`^${CONVERSATION_ID}$`, 'u');
/** A subagent's conversation, as the result of the call that started it names it. */
const STARTED_ID = new RegExp(`"conversationId":\\s*"(${CONVERSATION_ID})"`, 'gu');
/** A conversation's id anywhere in a text. */
const ANY_CONVERSATION = new RegExp(CONVERSATION_ID, 'gu');
/** A background task of a conversation's, as `<conversation>/task-3`. */
const TASK_ID = new RegExp(`${CONVERSATION_ID}/task-\\d+`, 'gu');
const TASK_SENDER = new RegExp(`^${CONVERSATION_ID}/task-\\d+$`, 'u');
/** How a background task's report begins, which says whether it ran to its end. */
const TASK_REPORT = /^Task id "([^"]+)" (finished|was canceled) with result:/u;
/** The line of a background command's report that says how it exited. */
const TASK_EXIT = /^Command exited with code (\d+)/mu;
/** The line of a background task's status that says whether it still runs. */
const TASK_STATUS = /^Status: (\w+)/mu;
/** How the list of the background tasks that run begins, which leaves out every one that ended. */
const TASKS_LISTED =
	/^(?:No background tasks are|You have \d+ background task\S*) currently running/mu;
/** The longest the Agent waits for a command, however long its model asks it to. */
const LONGEST_WAIT_MS = 10_000;
/** The command that compacts what came before, which the record keeps as the person's message. */
const COMPACT_COMMAND = '/compact';
/** The error of a response the person stopped. */
const STOPPED = 'context canceled by user';
/** What the error of a call says that the person did not allow, before it tells the model what not to try. */
const DECLINED = /(?:^|: )user denied permission (?:for|to) /u;
/** What it says where a hook, or a rule the person made earlier, kept a call from running, and why. */
const BLOCKED =
	/^tool call denied by pre-tool hook(?:: (.*))?$|(?:^|: )Permission denied for .*\. (Matches [\w-]+ deny rule)\.?$/su;
/** What the system says once it started again, which ended all that the conversation had running. */
const RESTARTED = /^\[Notice\] All your subagents and background tasks have been stopped/u;
/** What the system says as the Agent was about to stop and a hook had it go on, before the hook's words. */
const KEPT_GOING = /^Stop hook blocked termination:\s*/u;
/** The words of Antigravity's own hook that has it work on until the goal of `/goal` is reached. */
const GOAL_UNFINISHED = /^You are still working toward the user's goal\b/u;
/** What the system says of a subagent the person stopped where Antigravity lists them. */
const SUBAGENT_STOPPED = new RegExp(
	`^Subagent "(${CONVERSATION_ID})" has been explicitly canceled by the user`,
	'u',
);
/** What the system says of a subagent that an error ended, before the error itself. */
const SUBAGENT_FAILED = new RegExp(
	`^The subagent .{0,400}? with id "(${CONVERSATION_ID})" encountered an error[^:]*:?\\s*`,
	'su',
);

/** Antigravity's arguments, some of whose strings it writes as JSON again, as `"\"list\""`. */
function unquoted(value: unknown): unknown {
	if (typeof value === 'string') {
		if (value.length < 2 || !value.startsWith('"') || !value.endsWith('"')) return value;
		try {
			const parsed: unknown = JSON.parse(value);
			return typeof parsed === 'string' ? parsed : value;
		} catch {
			return value;
		}
	}
	if (value === null || typeof value !== 'object' || Array.isArray(value)) return value;
	return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, unquoted(entry)]));
}

/** The conversations a call names in a list, which Antigravity writes as one or as JSON again. */
function namedConversations({ ConversationIds: ids }: ToolArguments): readonly string[] {
	return ids === undefined ? [] : (JSON.stringify(ids).match(ANY_CONVERSATION) ?? []);
}

/** How long a step took, from the times Antigravity writes at the start of its output. */
function outputDuration(content: string): number | null {
	const created = recordTime(CREATED_AT.exec(content.slice(0, 200))?.[1]?.trim());
	const completed = completedAt(content);
	return created === null || completed === null ? null : Math.max(0, completed - created);
}

/** When a step was over, as its result says. */
function completedAt(content: string): number | null {
	return recordTime(COMPLETED_AT.exec(content.slice(0, 200))?.[1]?.trim());
}

/** The questions an `ask_question` call puts to the person; null where it names none. */
function askedQuestions(args: ToolArguments): ConversationQuestion[] | null {
	const asked = args.questions ?? [];
	if (asked.length === 0 || asked.some(({ question }) => question === undefined)) return null;
	return asked.map(({ is_multi_select: multiple, options, question }, index) => ({
		allowsNote: false,
		allowsOther: true,
		header: null,
		id: String(index),
		multiple: multiple === true,
		options: labelledOptions(options ?? []),
		title: question ?? '',
	}));
}

/**
 * What became of the questions of an `ask_question` call, as the lines of its result say: each
 * answer, with a question the person skipped left without one, or nothing read where the result has
 * no such lines, as the terminal took the answers. A call that ended with its turn has none.
 */
function settledQuestions(
	questions: readonly ConversationQuestion[],
	content: string,
	status: ConversationToolStatus,
): QuestionsSettled | 'failed' {
	if (status === 'interrupted') return { answers: [], note: null, outcome: 'void' };
	if (status !== 'succeeded') return 'failed';
	const answers: ConversationQuestionAnswer[] = [];
	let lines = 0;
	for (const [, number = '', text = ''] of content.matchAll(ANSWER_LINE)) {
		lines += 1;
		const question = questions[Number(number) - 1];
		if (question !== undefined && text.trim() !== SKIPPED) {
			answers.push(recordedAnswer(question, text.trim(), null));
		}
	}
	if (lines === 0) return { answers: [], note: null, outcome: 'elsewhere' };
	return { answers, note: null, outcome: 'answered' };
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

/**
 * The folder Antigravity CLI keeps a conversation's files in, each image the person gave it and
 * each a step took among them, which the Session lets the conversation's view read.
 */
const CONVERSATION_FILES = /[\\/]antigravity-cli[\\/]brain[\\/][^\\/]+[\\/]/u;

/** The path a media address names: a bare path as it stands, or a `file:` URL's. */
function mediaPath(address: string): string {
	if (!address.startsWith('file:')) return address;
	const path = address.replace(/^file:\/\//u, '').replace(/^\/(?=[A-Za-z]:)/u, '');
	try {
		return decodeURIComponent(path);
	} catch {
		return path;
	}
}

/** A path as its machine spells it, as the files process takes it: on Windows with `\` alone. */
function nativePath(path: string): string {
	return /^[A-Za-z]:[\\/]/u.test(path) ? path.replaceAll('/', '\\') : path;
}

/**
 * An image a record holds as a `data:` address, or names as a file: one in the conversation's own
 * folder reads from there when it shows, any other shows its file's name.
 */
function mediaImage(
	address: string,
	mediaType: string | undefined,
	line: JsonlLine,
	index: number,
): ConversationImage {
	if (address.startsWith('data:')) {
		const path = ['media', index, 'uri'];
		return {
			kind: 'content',
			mediaType: mediaType ?? 'image',
			reference: {
				token: encodeContentToken({ end: line.end, mode: 'image', path, start: line.start }),
			},
		};
	}
	const path = mediaPath(address);
	if (mediaType?.startsWith('image/') === true && CONVERSATION_FILES.test(path)) {
		const token = encodePartToken({ mediaType, path: nativePath(path) });
		return { kind: 'content', mediaType, reference: { token } };
	}
	return { kind: 'file', path };
}

/** The id of the message that the record's line `id` holds. */
function messageId(id: string): string {
	return `${id}.message`;
}

/** A call whose result the record at a later step holds. */
interface PendingCall {
	readonly args: ToolArguments;
	readonly name: string;
	readonly step: DraftToolStep;
	/** The turn the call's line is in; null for a call that no line shows. */
	readonly turn: DraftTurn | null;
}

/** A schedule that has not ended: what cuts it short, and how often it still fires. */
interface PendingSchedule {
	/** A message from anyone, as `any`, or from this sender ends it before its time. */
	readonly endedBy: string | null;
	/** Null for one that fires until it is stopped. */
	readonly left: number | null;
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
	/** The files the Agent wrote for the person to review, which show as plans. */
	readonly #plans = new ReviewedPlans();
	readonly #resolved = new Set<ConversationItem>();
	/** The calls that put questions to the person, which show as the record of what became of them. */
	readonly #questions = new Map<ConversationItem, QuestionCall>();
	/** Turns the Agent ended itself: a last response that made no call, or a compaction it was told to make. */
	readonly #answered = new Set<DraftTurn>();
	/** The cards of the subagents this conversation started, by their conversations' ids. */
	readonly #subagents = new Map<string, DraftToolStep>();
	/** For a subagent's conversation, the conversation of the Agent that handed it its task. */
	#parent: ConversationLink | null = null;
	/** The steps of the commands and schedules that went on in the background, by their tasks' ids. */
	readonly #tasks = new Map<string, DraftToolStep>();
	/** The commands, schedules and subagents that go on, by their tasks' or conversations' ids. */
	readonly #background = new BackgroundTasks();
	readonly #schedules = new Map<string, PendingSchedule>();
	/**
	 * The turn that last set a subagent to work, while the conversation itself tells that it works: once
	 * the turn is over, or the subagent has sent a message, which may be its answer, it no longer does.
	 */
	readonly #setToWork = new Map<string, DraftTurn>();
	/** How much of its model's context the conversation takes; null until an answer tells. */
	#contextSize: ConversationContextSize | null = null;
	/** Each step read, in order, with where reading stood before it, for a rewind back to it. */
	readonly #steps: {
		readonly contextSize: ConversationContextSize | null;
		readonly mark: AssemblerMark;
		readonly step: number;
	}[] = [];
	/** The error of the last try at a request that Antigravity goes on to make again; null for none. */
	#tried: ConversationItem | null = null;
	/** What a try at a request had written when it broke off, until another try has written something. */
	#brokenOff: { readonly item: ConversationItem; readonly turn: DraftTurn } | null = null;
	/** What tries that broke off had written, where a later one wrote it anew. */
	readonly #rewritten = new Set<ConversationItem>();
	/** The last turn before a fork, until the fork's first message says how it ended. */
	#leftByFork: DraftTurn | null = null;
	/**
	 * The turn that the person's last message ended, where nothing recorded says for certain how; null
	 * for one that does. Where Antigravity then says that it started again, an earlier run left it.
	 */
	#endedUntold: DraftTurn | null = null;
	/** Until when the calls of the last response went on; null where nothing says, or it made none. */
	#calledUntil: number | null = null;
	#firstPrompt: string | null = null;
	/** Where the next line of the record starts. */
	#next = 0;

	constructor(context: TranscriptContext) {
		this.#context = context;
	}

	read(line: JsonlLine): void {
		this.#next = line.end + 1;
		let value: unknown;
		try {
			value = JSON.parse(line.text);
		} catch {
			this.#unrecognized(line, 'invalid-line', null, 'line');
			return;
		}
		const parsed = antigravityRecord.safeParse(value);
		if (!parsed.success) {
			const origin = forkedFrom(value);
			if (origin === null) this.#unrecognized(line, 'record', null, 'record');
			else this.#fork(origin, line);
			return;
		}
		const record = parsed.data;
		const time = recordTime(record.created_at);
		const id = String(line.start);
		const passedOver = this.#passedOver(record.step_index);
		this.#startStep(record.step_index, line, time);
		switch (record.type) {
			case 'USER_INPUT': {
				const joins = !passedOver && this.#joinsTurn(time);
				if (!joins) this.#endTurn(passedOver);
				this.#userInput(record, line, id, time, joins);
				return;
			}
			case 'PLANNER_RESPONSE':
				this.#response(record, line, id, time);
				return;
			case 'GENERIC':
				if (this.#result(record, line)) this.#census.count(record.type, 'details');
				// The call of a part's first results is before the part.
				else if (!this.#context.partial) this.#unrecognized(line, 'GENERIC', time, 'record');
				return;
			case 'SYSTEM_MESSAGE': {
				const { turn: open } = this.#assembler;
				// An error ends the turn unless agy asks its model again, so what comes to agy next starts one.
				if (open?.items.at(-1)?.kind === 'error') open.closed = true;
				const content = record.content ?? '';
				const handedOn = antigravityHandedOn(content);
				if (handedOn !== null) {
					this.#handedOn(handedOn, line, id, time);
					return;
				}
				this.#census.count(record.type, 'notice');
				const said = antigravityMessageText(content);
				const text = lineText(line, said, ['content'], 'agy-message', TEXT_LIMITS.notice);
				const notice = this.#systemNotice(said, text, id, time);
				if (notice !== null) this.#assembler.add(notice);
				return;
			}
			case 'ERROR_MESSAGE': {
				this.#census.count(record.type, 'error');
				const field = record.error === undefined ? 'content' : 'error';
				const text = record.error ?? record.content ?? '';
				const { cause, resetsAfter, tried, words } = antigravityError(text);
				const shown =
					words.length <= TEXT_LIMITS.notice.inline
						? inlineText(words)
						: lineText(line, text, [field], 'text', TEXT_LIMITS.notice);
				const resetsAt = time === null || resetsAfter === null ? null : time + resetsAfter;
				const error = errorItem(id, time, shown, cause, resetsAt);
				this.#tried = tried ? error : null;
				this.#assembler.add(error);
				return;
			}
			case 'CHECKPOINT': {
				this.#census.count(record.type, 'divider');
				// Its own counts are of what the summary took, not of what the conversation takes now.
				this.#contextSize = { kind: 'compacted' };
				const content = record.content ?? '';
				const turn = this.#assembler.turn;
				if (turn?.prompt?.via === 'command') this.#answered.add(turn);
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
					origin: null,
					separator: 'compaction',
					settings: [],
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
			if (this.#rewritten.size > 0) {
				turn.items = turn.items.filter((item) => !this.#rewritten.has(item));
			}
			const lastItem = turn.items.at(-1);
			if (lastItem?.kind === 'error' && turn.ending !== 'interrupted') turn.ending = 'failed';
			else if (this.#answered.has(turn)) turn.ending = 'completed';
			else if (turn.ending !== 'failed' && endsAtRefusal(turn.items)) {
				turn.calledOff = undefined;
				turn.ending = 'interrupted';
			} else if (!last && turn.ending === 'unfinished') turn.ending = leftTurnEnding(turn);
			placeRequests(turn, this.#questions);
			settleUnresolvedSteps(turn, this.#resolved, (subagent) => this.#tells(subagent));
		});
		return {
			background: this.#background
				.list()
				.map((task) =>
					task.kind === 'subagent' && !this.#tellsOf(task.id)
						? { ...task, state: 'unknown' }
						: task,
				),
			context: this.#contextSize,
			entries: this.#plans.placed(entries),
			id: this.#context.id ?? 'antigravity',
			lastStep: this.#steps.at(-1)?.step ?? null,
			nextMessage: messageId(String(this.#next)),
			parent: this.#parent,
			pullRequest: null,
			source: 'antigravity',
			title: this.#context.title ?? (this.#context.partial ? null : this.#firstPrompt),
			truncatedStart: this.#context.partial,
			workspace: this.#context.workspace,
		};
	}

	census(): readonly CensusEntry[] {
		return this.#census.entries();
	}

	/**
	 * Whether Antigravity used the number of a step before `step` that its record leaves out, as it
	 * does for the error that ends a turn; the step of a call that was cut short is none of these.
	 */
	#passedOver(step: number): boolean {
		const last = this.#steps.at(-1)?.step ?? step;
		if (step - last - 1 > this.#pending.size) return true;
		for (let missing = last + 1; missing < step; missing += 1) {
			if (!this.#pending.has(missing)) return true;
		}
		return false;
	}

	/**
	 * What follows is a fork of the conversation `origin`, which keeps whatever still ran in it: its
	 * tasks report there, and nothing here says any more how they went.
	 */
	#fork(origin: string, line: JsonlLine): void {
		this.#census.count('fork', 'divider');
		const { turn } = this.#assembler;
		if (turn !== null) turn.closed = true;
		this.#leftByFork = turn;
		this.#schedules.clear();
		this.#background.endWhere(() => true);
		this.#assembler.separate({
			compaction: null,
			id: `f${String(line.start)}`,
			kind: 'separator',
			origin,
			separator: 'fork',
			settings: [],
			time: null,
			turns: [],
		});
	}

	/**
	 * Whether a message sent at `time` went into the turn under way, which Antigravity records after
	 * the calls that went on meanwhile. One that starts a turn is sent once they are over.
	 */
	#joinsTurn(time: number | null): boolean {
		const { turn } = this.#assembler;
		const until = this.#calledUntil;
		if (turn === null || turn.closed || time === null || until === null) return false;
		return time <= until && this.#pending.size === 0;
	}

	/**
	 * The person's next message is here: `failed` says an error the record leaves out ended the turn
	 * before it. A call whose result never came, or a request that was to be made again, was cut short
	 * by the person, unless the message turns out to be the first of a new run.
	 */
	#endTurn(failed: boolean): void {
		const turn = this.#assembler.turn ?? this.#leftByFork;
		this.#leftByFork = null;
		const told = turn === null || (turn.ending === 'interrupted' && turn.calledOff !== true);
		this.#endedUntold = told ? null : turn;
		if (turn === null) return;
		turn.calledOff = undefined;
		if (failed) turn.ending = 'failed';
		else if (
			[...this.#pending.values()].some((call) => call.turn === turn) ||
			(this.#tried !== null && turn.items.at(-1) === this.#tried)
		) {
			turn.ending = 'interrupted';
		}
	}

	/**
	 * Takes back what follows the last step the conversation has, as the record's next step would:
	 * that one says so only once the person has gone on from where they went back to.
	 */
	endAt({ size, step }: TranscriptEnd): void {
		if (this.#next === size) this.#takeBack(step + 1, size, null);
	}

	/**
	 * Notes where a step starts. A step number that comes again, or an earlier one, says the person
	 * rewound the conversation to it.
	 */
	#startStep(step: number, line: JsonlLine, time: number | null): void {
		this.#takeBack(step, line.start, time);
		this.#steps.push({ contextSize: this.#contextSize, mark: this.#assembler.mark(), step });
	}

	/**
	 * Takes back `step` and every one after it, as the person rewound the conversation where the record
	 * held `at` bytes: they leave the conversation for a rewind divider, and it goes on from there.
	 */
	#takeBack(step: number, at: number, time: number | null): void {
		let kept = this.#steps.length;
		while (kept > 0 && (this.#steps[kept - 1]?.step ?? -1) >= step) kept -= 1;
		const rewound = this.#steps[kept];
		if (rewound === undefined) return;
		this.#steps.length = kept;
		this.#contextSize = rewound.contextSize;
		// A map lets the entry it is at go while it iterates.
		for (const pending of this.#pending.keys()) {
			if (pending >= step) this.#pending.delete(pending);
		}
		this.#assembler.rewind(rewound.mark, {
			compaction: null,
			id: `r${String(at)}`,
			kind: 'separator',
			origin: null,
			separator: 'rewind',
			settings: [],
			time,
			turns: [],
		});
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

	/**
	 * A message Antigravity hands on to the conversation, which never shows as the person's: a
	 * subagent's, or what it last said as it stopped for now, goes on the card of the call that started
	 * it, with a line where the Agent took it; a background task's report says how the task ended, and
	 * a timer's says it fired; one from another Agent that opens the conversation is the task of the
	 * subagent whose conversation this is, and any other is a message; the system's is a notice. A
	 * sender of no such form is unrecognized.
	 */
	#handedOn(handedOn: AntigravityHandedOn, line: JsonlLine, id: string, time: number | null): void {
		const { content, idle, sender, sentAt } = handedOn;
		const text = (limits: TextLimits): ConversationText =>
			lineText(line, content, ['content'], 'agy-message', limits);
		const from = idle ?? sender;
		this.#heard(from);
		const card = this.#subagents.get(from);
		const subagent = card?.subagent ?? null;
		if (card !== undefined && subagent !== null) {
			this.#census.count('SYSTEM_MESSAGE/subagent', 'subagent');
			const result = content === '' ? null : text(TEXT_LIMITS.reply);
			card.subagent = { ...subagent, result: result ?? subagent.result };
			const at = sentAt ?? time;
			// One sent before the subagent was last set to work tells of what it did before that.
			if (subagent.since === null || at === null || at >= subagent.since) {
				this.#setToWork.delete(from);
				if (idle === null) subagentWorkedUntil(card, at);
				else this.#does([from], 'idle', at);
			}
			const task: ConversationTaskReport = {
				command: null,
				exitCode: null,
				result,
				state: null,
				target: { id: from, kind: 'subagent', name: subagent.name ?? card.subject },
			};
			this.#assembler.add(noticeItem(id, time, 'message', text(TEXT_LIMITS.notice), { task }));
		} else if (TASK_SENDER.test(sender)) {
			this.#census.count('SYSTEM_MESSAGE/task', 'trigger');
			this.#assembler.add(this.#taskReport(sender, content, text, id, time));
		} else if (idle === null && AGENT_SENDER.test(sender) && this.#opens()) {
			this.#census.count('SYSTEM_MESSAGE/parent', 'message');
			this.#parent = { id: sender };
			this.#firstPrompt ??= content === '' ? null : firstLine(content).slice(0, 200);
			const task = userMessageItem(id, time, text(TEXT_LIMITS.prompt), 'typed');
			this.#assembler.start(`t${id}`, task, time);
		} else if (idle !== null || AGENT_SENDER.test(sender)) {
			this.#census.count('SYSTEM_MESSAGE/agent', 'trigger');
			const task: ConversationTaskReport | null =
				sender === this.#parent?.id
					? {
							command: null,
							exitCode: null,
							result: content === '' ? null : text(TEXT_LIMITS.reply),
							state: null,
							target: { id: sender, kind: 'main', name: null },
						}
					: null;
			this.#assembler.add(noticeItem(id, time, 'message', text(TEXT_LIMITS.notice), { task }));
		} else if (sender === 'system') {
			this.#census.count('SYSTEM_MESSAGE/system', 'notice');
			const notice = this.#systemNotice(content, text(TEXT_LIMITS.notice), id, time);
			if (notice !== null) this.#assembler.add(notice);
		} else {
			this.#unrecognized(line, 'SYSTEM_MESSAGE', time, 'record');
		}
	}

	/** Whether what is read now opens the conversation, which a reading from partway in never knows. */
	#opens(): boolean {
		return !this.#context.partial && this.#assembler.mark().entries === 0;
	}

	/**
	 * What the system says to the conversation: that it started again, which ended all that ran, that a
	 * hook had the Agent go on, as its goal has it do until it is reached, or that a subagent was
	 * stopped or failed, which its card then shows; anything else in its words. Null for a start that
	 * ended nothing, which it says each time the conversation is opened again.
	 */
	#systemNotice(
		said: string,
		text: ConversationText,
		id: string,
		time: number | null,
	): ConversationNotice | null {
		if (RESTARTED.test(said)) {
			const left = this.#endedUntold;
			this.#endedUntold = null;
			if (left !== null) {
				left.ending = 'unfinished';
				left.left = true;
			}
			const ended =
				this.#background.list().length > 0 ||
				[...this.#subagents.values()].some(
					({ subagent }) => subagent !== null && subagentOnItsWay(subagent),
				);
			this.#background.endWhere(({ kind }) => kind !== 'subagent');
			this.#does(this.#subagents.keys(), 'stopped', time, true);
			return ended ? noticeItem(id, time, 'restarted', text) : null;
		}
		const kept = KEPT_GOING.exec(said);
		if (kept !== null) {
			return GOAL_UNFINISHED.test(said.slice(kept[0].length))
				? noticeItem(id, time, 'goal', text, { goal: 'unfinished' })
				: noticeItem(id, time, 'hook', text);
		}
		const failed = SUBAGENT_FAILED.exec(said);
		const subagent = failed?.[1] ?? SUBAGENT_STOPPED.exec(said)?.[1];
		const card = subagent === undefined ? undefined : this.#subagents.get(subagent);
		if (subagent === undefined || card === undefined) return noticeItem(id, time, 'system', text);
		const state = failed === null ? 'stopped' : 'failed';
		this.#does([subagent], state, time);
		if (failed !== null) {
			const error = firstLine(said.slice(failed[0].length));
			card.failure = { httpStatus: null, reason: null, text: error === '' ? null : error };
		}
		const task: ConversationTaskReport = {
			command: null,
			exitCode: null,
			result: null,
			state,
			target: { id: subagent, kind: 'subagent', name: card.subagent?.name ?? card.subject },
		};
		return noticeItem(id, time, 'task', text, { task });
	}

	/** Ends the schedules that a message from `sender` cuts short, as the Agent set them to be. */
	#heard(sender: string): void {
		for (const [task, { endedBy }] of this.#schedules) {
			if (endedBy === 'any' || endedBy === sender) this.#endTask(task);
		}
	}

	/** Takes note that a schedule fired, which ends one that fires no more. */
	#fired(task: string): void {
		const schedule = this.#schedules.get(task);
		const set = this.#background.get(task);
		const left = (schedule?.left ?? Number.POSITIVE_INFINITY) - 1;
		if (schedule === undefined || set === undefined || left <= 0) {
			this.#endTask(task);
			return;
		}
		this.#schedules.set(task, { ...schedule, left: Number.isFinite(left) ? left : null });
		this.#background.start(task, { ...set, nextFireAt: null });
	}

	#endTask(task: string): void {
		this.#background.end(task);
		this.#schedules.delete(task);
	}

	/**
	 * What a background task hands on: a timer's firing, in the words the Agent set it with, or the
	 * task's report, which says how it ended where it says so; each links the step that started it.
	 */
	#taskReport(
		sender: string,
		content: string,
		text: (limits: TextLimits) => ConversationText,
		id: string,
		time: number | null,
	): ConversationNotice {
		const report = TASK_REPORT.exec(content);
		const taskId = report?.[1] ?? sender;
		const step = this.#tasks.get(taskId);
		if (report === null && step?.action === 'schedule') {
			this.#fired(taskId);
			const task: ConversationTaskReport = {
				command: null,
				exitCode: null,
				result: null,
				state: null,
				target: { id: taskId, kind: 'task', name: step.subject },
			};
			return noticeItem(id, time, 'schedule', text(TEXT_LIMITS.notice), { task });
		}
		if (report !== null) this.#endTask(taskId);
		const result = text(TEXT_LIMITS.reply);
		const exit = TASK_EXIT.exec(content)?.[1];
		const exitCode = exit === undefined ? null : Number(exit);
		let state: ConversationTaskReport['state'] = null;
		if (report?.[2] === 'was canceled') state = 'stopped';
		else if (report !== null) state = exitCode === null || exitCode === 0 ? 'finished' : 'failed';
		const task: ConversationTaskReport = {
			command: taskCommand(step),
			exitCode,
			result,
			state,
			target: { id: sender, kind: 'task', name: step?.subject ?? null },
		};
		return noticeItem(id, time, 'task', result, { task });
	}

	/** Takes the person's message, which `joins` the turn under way or starts one. */
	#userInput(
		record: AntigravityRecord,
		line: JsonlLine,
		id: string,
		time: number | null,
		joins: boolean,
	): void {
		const text = antigravityMessageText(record.content ?? '');
		const decided = joins ? [] : this.#plans.decided(id, time, text);
		this.#census.count(record.type, decided.length === 0 ? 'message' : 'approval');
		if (decided.length > 0) {
			this.#pending.clear();
			this.#calledUntil = null;
			this.#assembler.start(`t${id}`, null, time);
			for (const decision of decided) this.#assembler.add(decision);
			return;
		}
		this.#firstPrompt ??= text === '' ? null : firstLine(ownWords(text)).slice(0, 200);
		const images: ConversationImage[] = (record.media ?? []).map(
			({ mime_type: mediaType, uri }, index) => mediaImage(uri ?? '', mediaType, line, index),
		);
		this.#pending.clear();
		const shown = lineText(line, text, ['content'], 'agy-message', TEXT_LIMITS.prompt);
		const planned = antigravityPlanned(record.content ?? '');
		if (joins) {
			this.#assembler.add({ ...userMessageItem(id, time, shown, 'queued', images), planned });
			return;
		}
		this.#calledUntil = null;
		const command = text === COMPACT_COMMAND || antigravityCommand(record.content ?? '', text);
		const via = command ? 'command' : 'typed';
		const prompt = { ...userMessageItem(id, time, shown, via, images), planned };
		this.#assembler.start(`t${id}`, prompt, time);
	}

	#response(record: AntigravityRecord, line: JsonlLine, id: string, time: number | null): void {
		const assembler = this.#assembler;
		this.#calledUntil = null;
		const {
			cache_read_tokens: kept = 0,
			input_tokens: read = 0,
			output_tokens: written = 0,
		} = record;
		// One that broke off counts nothing, and leaves what the answer before it took.
		const tokens = kept + read + written;
		if (tokens > 0) this.#contextSize = { kind: 'counted', tokens };
		const thinking = record.thinking ?? '';
		if (thinking.trim() !== '') {
			this.#census.count(`${record.type}/thinking`, 'thinking');
			assembler.add({
				durationMs: null,
				heading: false,
				id: `${id}.thinking`,
				kind: 'thinking',
				text: lineText(line, thinking, ['thinking'], 'text', TEXT_LIMITS.thinking),
				time,
			});
		}
		const content = antigravityAnswerText(record.content ?? '');
		const calls = record.tool_calls ?? [];
		const before = this.#brokenOff;
		if (before !== null && (content !== '' || calls.length > 0)) {
			if (before.turn === assembler.turn && !before.turn.closed) this.#rewritten.add(before.item);
			this.#brokenOff = null;
		}
		const brokeOff = record.error !== undefined && record.error !== STOPPED;
		if (content !== '') {
			this.#census.count(`${record.type}/content`, 'text');
			const item: ConversationItem = {
				id: messageId(id),
				kind: 'assistant-message',
				role: null,
				text: lineText(line, content, ['content'], 'agy-answer', TEXT_LIMITS.answer),
				time,
				writing: false,
			};
			const turn = assembler.add(item);
			if (brokeOff) this.#brokenOff = { item, turn };
		}
		calls.forEach((call, index) => {
			const parsed = toolArguments.safeParse(unquoted(call.args));
			const args: ToolArguments = parsed.success ? parsed.data : {};
			const lookup = LOOKUPS.has(`${call.name}:${args.Action ?? ''}`);
			const document = WRITES.has(call.name) ? documentIn(args) : null;
			const landing = document === null ? (TOOL_LANDINGS.get(call.name) ?? 'step') : 'plan';
			this.#census.count(`${record.type}/tool_call/${call.name}`, lookup ? 'internal' : landing);
			const argsPath = ['tool_calls', index, 'args'];
			const step = this.#step(call.name, args, `${id}.${String(index)}`, time, line, argsPath);
			const mcp = call.name === MCP_CALL;
			const input = mcp ? args.Arguments : call.args;
			const inputPath = mcp ? [...argsPath, 'Arguments'] : argsPath;
			const json = input === undefined ? '' : JSON.stringify(input, null, 2);
			step.input = json === '' ? null : lineText(line, json, inputPath, 'json', TEXT_LIMITS.input);
			this.#change(step, call.name, args, line, argsPath, document);
			const questions = call.name === 'ask_question' ? askedQuestions(args) : null;
			if (questions !== null) {
				this.#questions.set(step, { blocking: true, questions, settled: null, step });
			}
			// A lookup's result still arrives, and pairs with the call that no line shows.
			const turn = lookup ? null : assembler.add(step);
			this.#pending.set(record.step_index + 1 + index, { args, name: call.name, step, turn });
		});
		const turn = assembler.turn;
		if (turn === null) return;
		if (calls.length > 0) {
			this.#answered.delete(turn);
			return;
		}
		// Its connection broke: agy records that as an error next, and asks its model again in the turn.
		if (brokeOff) return;
		const calledOff = STATUSES.get(record.status ?? '') === 'interrupted';
		const stopped = calledOff || record.error === STOPPED;
		if (stopped) {
			turn.calledOff = calledOff;
			turn.ending = 'interrupted';
		} else this.#answered.add(turn);
		if (content.trim() !== '' || stopped) turn.closed = true;
		// One with nothing in it agy records as an error next, and asks its model again in the same turn.
		else if (!turn.closed) turn.lastTime = time ?? turn.lastTime;
	}

	#step(
		name: string,
		args: ToolArguments,
		id: string,
		time: number | null,
		line: JsonlLine,
		argsPath: readonly (number | string)[],
	): DraftToolStep {
		let action = ACTIONS.get(name) ?? 'other';
		if (name === 'write_file' && args.Overwrite === true) action = 'edit';
		if (name === 'manage_task' && args.Action === 'kill') action = 'stop';
		const tool = action === 'mcp' ? (args.ToolName ?? name) : name;
		const step = toolStep(id, time, action, tool, toolSubject(args));
		const markdown = (key: string, value: string | undefined): ReturnType<typeof lineText> | null =>
			value === undefined || value.trim() === ''
				? null
				: lineText(line, value, [...argsPath, key], 'text', TEXT_LIMITS.reply);
		switch (action) {
			case 'mcp':
				step.server = args.ServerName ?? null;
				break;
			case 'message': {
				const text = markdown('Message', args.Message);
				step.message = text === null ? null : { task: false, text };
				step.target = this.#recipient(args.Recipient ?? null);
				break;
			}
			case 'plan':
				step.plan = (args.steps ?? []).map(({ status, title }) => ({
					status: PLAN_STATUSES.get(status) ?? 'pending',
					text: title,
				}));
				break;
			case 'read': {
				const { EndLine: end, StartLine: start } = args;
				if (start !== undefined && end !== undefined && end >= start) {
					step.readRange = { end, kind: 'lines', start };
				}
				break;
			}
			case 'run':
				step.command = stepCommand(args.CommandLine ?? '', null, args.toolSummary ?? null);
				break;
			case 'schedule': {
				const seconds = args.DurationSeconds;
				step.schedule = {
					afterMs: seconds === undefined ? null : seconds * 1000,
					change: 'set',
					description: args.CronExpression ?? null,
				};
				step.subject = args.Prompt === undefined ? null : firstLine(args.Prompt);
				break;
			}
			case 'stop':
				step.subject = null;
				step.target =
					name === 'manage_task'
						? { id: args.TaskId ?? null, kind: 'task', name: null }
						: this.#ended(args);
				break;
			case 'subagent':
				step.subagent = startedSubagent(args.Role ?? args.TypeName ?? null, {
					agentType: args.TypeName ?? null,
					model: args.Model ?? null,
					task: markdown('Prompt', args.Prompt),
				});
				break;
			case 'web':
				step.scope = args.domain ?? null;
				break;
			default:
				break;
		}
		return step;
	}

	/**
	 * Whom a message goes to: a subagent this conversation started, by its card's name, or the Agent
	 * that handed this one its task. Any other Agent is named by its conversation's id, which tells the
	 * person nothing.
	 */
	#recipient(to: string | null): ConversationTarget {
		if (to !== null && to === this.#parent?.id) return { id: to, kind: 'main', name: null };
		const subagent = to === null ? null : (this.#subagents.get(to)?.subagent ?? null);
		if (subagent !== null) return { id: to, kind: 'subagent', name: subagent.name };
		return { id: null, kind: 'subagent', name: to !== null && AGENT_SENDER.test(to) ? null : to };
	}

	/** The subagents a call ends: every one, or those whose conversations it names, by their cards. */
	#ended(args: ToolArguments): ConversationTarget {
		if (args.Action !== 'kill') return { id: null, kind: 'subagents', name: null };
		const ids = namedConversations(args);
		const names = ids.flatMap((id) => this.#subagents.get(id)?.subagent?.name ?? []);
		return {
			id: ids.length === 1 ? (ids[0] ?? null) : null,
			kind: 'subagent',
			name: names.length === 0 ? null : names.join(', '),
		};
	}

	/** What a call that worked leaves the subagents doing: a message sets one to work, a kill ends them. */
	#acted(name: string, args: ToolArguments, shown: string, time: number | null): void {
		if (name === 'send_message') {
			const to = args.Recipient ?? '';
			// Its work counts from this message, whether or not it was still at work.
			this.#background.end(to);
			this.#does([to], 'running', time);
		} else if (name === 'manage_subagents') {
			if (args.Action === 'list') this.#listed(shown, time);
			else if (args.Action === 'kill') this.#does(namedConversations(args), 'stopped', time);
			else if (args.Action === 'kill_all') this.#does(this.#subagents.keys(), 'stopped', time);
		}
	}

	/** What the Agent's list of its subagents says each does now. */
	#listed(shown: string, time: number | null): void {
		const listed = listedSubagents.safeParse(jsonOf(shown.slice(shown.indexOf('['))));
		if (!listed.success) return;
		for (const { conversationId, state: word, stateDetail } of listed.data) {
			const state = SUBAGENT_STATES.get(word);
			if (state === undefined) continue;
			this.#does([conversationId], state, time);
			const card = this.#subagents.get(conversationId);
			if (card === undefined || state !== 'failed') continue;
			card.failure = { httpStatus: null, reason: null, text: firstLine(stateDetail ?? '') || null };
		}
	}

	/**
	 * Puts what the subagents of these conversations do now on their cards, `onlyAtWork` on those of the
	 * ones that work; one that works goes on in the background from then on.
	 */
	#does(
		conversations: Iterable<string>,
		state: ConversationSubagentState,
		time: number | null,
		onlyAtWork = false,
	): void {
		for (const id of conversations) {
			const card = this.#subagents.get(id);
			const subagent = card?.subagent ?? null;
			if (card === undefined || subagent === null) continue;
			if (onlyAtWork && !subagentOnItsWay(subagent)) continue;
			const atWork = this.#background.get(id) !== undefined;
			if (state === 'running' && !atWork) subagentWorks(card, time);
			else subagentStands(card, state, time);
			if (state !== 'running') {
				this.#setToWork.delete(id);
				this.#background.end(id);
				continue;
			}
			const { turn } = this.#assembler;
			if (turn !== null) this.#setToWork.set(id, turn);
			// A card that stands for several subagents is listed once, by the one it opens.
			if (atWork || subagent.conversation?.id !== id) continue;
			this.#background.start(id, {
				conversation: subagent.conversation,
				kind: 'subagent',
				startedAt: time,
				stepId: card.id,
				title: subagent.name ?? card.subject ?? '',
			});
		}
	}

	/** Whether the conversation itself tells that a subagent whose card says it works does. */
	#tells({ conversation }: ConversationSubagent): boolean {
		return conversation !== null && this.#tellsOf(conversation.id);
	}

	#tellsOf(conversation: string): boolean {
		const turn = this.#setToWork.get(conversation);
		return turn !== undefined && !turn.closed && turn === this.#assembler.turn;
	}

	/**
	 * Puts what goes on by itself in the background, as the result of the call that started it says: a
	 * command, or a schedule, of which a timer is over once its time has come, though the Agent takes
	 * its word only when it can.
	 */
	#startTask(task: string, { args, step }: PendingCall, time: number | null): void {
		this.#tasks.set(task, step);
		step.backgroundId = task;
		// agy lists a command by all of its lines, by which the one to stop is found there.
		const title = step.command?.commandLine ?? step.subject ?? '';
		// The call's own time is that of the answer that holds it, which may have begun long before.
		const started = { startedAt: time ?? step.time, stepId: step.id, title };
		if (step.action !== 'schedule') {
			const description = step.command?.description ?? null;
			this.#background.start(task, { ...started, description, kind: 'command' });
			return;
		}
		const after = step.schedule?.afterMs ?? null;
		const nextFireAt = after === null || time === null ? null : time + after;
		this.#background.start(task, {
			...started,
			endsAt: nextFireAt,
			kind: 'schedule',
			nextFireAt,
		});
		this.#schedules.set(task, {
			endedBy: args.TimerCondition ?? null,
			left: after === null ? (args.MaxIterations ?? null) : 1,
		});
	}

	/**
	 * What a call about the background tasks says of them: one it stopped, or could not as it no longer
	 * ran, has ended, as has one whose status says so and every one a list leaves out.
	 */
	#checkedTasks(args: ToolArguments, shown: string): void {
		const { Action: action, TaskId: task = '' } = args;
		if (action === 'kill') this.#endTask(task);
		else if (action === 'status') {
			const status = TASK_STATUS.exec(shown)?.[1];
			if (status !== undefined && status !== 'RUNNING') this.#endTask(task);
		} else if (action === 'list' && TASKS_LISTED.test(shown)) {
			const listed = new Set(shown.match(TASK_ID));
			for (const { id, kind } of this.#background.list()) {
				if (kind !== 'subagent' && !listed.has(id)) this.#endTask(id);
			}
		}
	}

	/** The change an edit or a new file asks for, which its result confirms. */
	#change(
		step: DraftToolStep,
		name: string,
		args: ToolArguments,
		line: JsonlLine,
		argsPath: readonly (number | string)[],
		document: WrittenDocument | null,
	): void {
		const path = args.Path;
		if (path === undefined) return;
		const edits = name === 'edit_file' ? askedEdits(args) : [];
		const content = name === 'write_file' ? args.Content : undefined;
		const appended = args.Append === true ? content : undefined;
		if (edits.length > 0 || appended !== undefined) {
			this.#plans.changes(
				step,
				appended === undefined
					? { document, edits, kind: 'edit', path }
					: { content: appended, document, kind: 'append', path },
			);
			const diff = editText(args);
			step.changes = [
				{
					...diffCounts(diff),
					change: 'edited',
					diff: lineText(line, diff, argsPath, 'edit', TEXT_LIMITS.diff),
					movedTo: null,
					path,
				},
			];
			return;
		}
		if (content !== undefined) {
			const overwrite = args.Overwrite === true;
			const text = lineText(line, content, [...argsPath, 'Content'], 'text', TEXT_LIMITS.reply);
			this.#plans.changes(step, { document, kind: 'write', path, text, whole: content });
			step.changes = [
				{
					added: lineCount(content),
					change: overwrite ? 'edited' : 'created',
					diff: lineText(
						line,
						createdText(content),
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
		const { args, name, step } = call;
		const time = recordTime(record.created_at);
		this.#resolved.add(step);
		const content = record.content ?? '';
		const command = step.command === null ? null : antigravityCommandOutput(content);
		const shown = command === null ? antigravityOutputText(content) : command.text;
		let status = STATUSES.get(record.status ?? '') ?? 'unknown';
		if (record.truncated_fields?.includes('content') === true) step.outputCut = { kind: 'agent' };
		step.images = (record.media ?? []).flatMap(({ mime_type: mediaType, uri }, index) => {
			if (uri === undefined || uri === '') return [];
			return [mediaImage(uri, mediaType, line, index)];
		});
		const error = record.error;
		if (status === 'failed' && error !== undefined && DECLINED.test(error)) {
			status = 'denied';
			step.output = null;
		} else if (status === 'failed' && error !== undefined && error !== '') {
			const blocked = BLOCKED.exec(error);
			if (blocked !== null) {
				status = 'blocked';
				const reason = firstLine(blocked[1] ?? blocked[2] ?? '').slice(0, 300);
				step.failure = { httpStatus: null, reason: null, text: reason === '' ? null : reason };
			}
			step.output = lineText(line, error, ['error'], 'text', TEXT_LIMITS.output);
		} else {
			step.output =
				shown.trim() === ''
					? null
					: lineText(
							line,
							shown,
							['content'],
							command === null ? 'agy-output' : 'agy-command',
							TEXT_LIMITS.output,
						);
		}
		// What starts a subagent only starts it, which says nothing of how long it works.
		if (step.subagent === null) step.durationMs = outputDuration(content);
		if (step.command !== null) {
			const failed = FAILED_COMMAND.exec(shown.slice(-300));
			const exitCode = command?.exitCode ?? (failed === null ? null : Number(failed[1]));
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
		this.#plans.settled(step, status === 'succeeded');
		let until = completedAt(content);
		// The Agent waits for a command so long before it goes on in the background.
		if (status === 'background' && time !== null) {
			until = time + Math.min(args.WaitMsBeforeAsync ?? 0, LONGEST_WAIT_MS);
		}
		if (until !== null) this.#calledUntil = Math.max(this.#calledUntil ?? until, until);
		const { turn } = this.#assembler;
		if (turn !== null && turn === call.turn) {
			if (until !== null) turn.lastTime = Math.max(turn.lastTime ?? until, until);
			if (status === 'interrupted') {
				turn.calledOff = true;
				turn.closed = true;
				turn.ending = 'interrupted';
			}
		}
		if (step.subagent !== null) {
			for (const [, started = ''] of shown.matchAll(STARTED_ID)) {
				this.#subagents.set(started, step);
				// The subagent's own conversation, which its card opens.
				step.subagent = {
					...step.subagent,
					conversation: step.subagent.conversation ?? { id: started },
				};
				this.#does([started], 'running', step.time);
			}
		}
		if (status === 'background') {
			for (const [task] of shown.matchAll(TASK_ID)) this.#startTask(task, call, time);
		}
		if (status === 'succeeded') this.#acted(name, args, shown, time);
		if (name === 'manage_task') this.#checkedTasks(args, shown);
		const asked = this.#questions.get(step);
		if (asked !== undefined) asked.settled = settledQuestions(asked.questions, shown, status);
		return true;
	}
}
