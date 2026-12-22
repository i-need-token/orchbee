import { z } from 'zod';

import { RecordCensus, type CensusEntry, type RecordLanding } from '../agent-conversation-coverage';
import type {
	AgentConversation,
	ApprovalOption,
	ConversationErrorCause,
	ConversationFailureReason,
	ConversationFileChange,
	ConversationImage,
	ConversationItem,
	ConversationLink,
	ConversationMessagePart,
	ConversationNotice,
	ConversationNoticeTopic,
	ConversationPlanEntry,
	ConversationPullRequest,
	ConversationQuestion,
	ConversationRequestRecord,
	ConversationStepFailure,
	ConversationSubagent,
	ConversationTarget,
	ConversationTaskReport,
	ConversationText,
	ConversationToolAction,
	ConversationToolStatus,
	ConversationUnrecognized,
	ConversationUserMessage,
} from '../agent-conversation-model';
import { BackgroundTasks } from './BackgroundTasks';
import {
	ConversationAssembler,
	type DraftSeparator,
	type DraftToolStep,
	type DraftTurn,
	type DraftUserMessage,
} from './ConversationAssembler';
import { errorCause } from './errorCause';
import type { JsonlLine } from './jsonl-lines';
import {
	approvalSubject,
	OWN_AGENT,
	placeRequests,
	recordedAnswer,
	recordedOption,
	type QuestionCall,
	type QuestionsSettled,
} from './recorded-requests';
import {
	createdText,
	detached,
	encodeContentToken,
	inlineText,
	pastedBlocks,
	patchText,
	plainText,
	replacementText,
} from './transcript-content';
import {
	errorItem,
	firstLine,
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
	taggedText,
	taskCommand,
	TEXT_LIMITS,
	toolStep,
	userMessageItem,
	type TranscriptContext,
	type TranscriptReader,
} from './transcript-reader';

/**
 * Records that keep Claude Code's own accounts, which name the record type first and show nothing,
 * by why: its bookkeeping, or what a feature to come will read.
 */
const BOOKKEEPING: ReadonlyMap<string, RecordLanding> = new Map([
	['api-request', 'internal'],
	['api-request-blob', 'internal'],
	['api-request-route', 'internal'],
	['api-request-shape', 'internal'],
	['atis-latch', 'internal'],
	// A call that starts while its answer is still being written, whose own record follows.
	['call-started', 'duplicate'],
	['cost-state', 'later'],
	['data-flow-incomplete', 'internal'],
	['data-flow-records', 'internal'],
	['derived-from', 'later'],
	['file-history-delta', 'later'],
	['file-history-snapshot', 'later'],
	['fork-context-ref', 'later'],
	['frame-link', 'internal'],
	['last-prompt', 'later'],
	['mode', 'controls'],
	['permission-mode', 'controls'],
	// The queued messages a turn took up arrive as attachments of their own.
	['queue-operation', 'duplicate'],
	['session-owner', 'internal'],
	['tools-used', 'internal'],
]);

/** Attachments that show nothing, by why: most carry context for the model, not for the person. */
const HIDDEN_ATTACHMENTS: ReadonlyMap<string, RecordLanding> = new Map([
	['agent_listing_delta', 'model-context'],
	['auto_mode', 'controls'],
	['command_permissions', 'model-context'],
	['compact_file_reference', 'model-context'],
	['credential_org', 'model-context'],
	['critical_system_reminder', 'model-context'],
	['date', 'model-context'],
	['deferred_tools_delta', 'model-context'],
	['deferred_tools_record', 'model-context'],
	['edited_text_file', 'model-context'],
	['environment', 'model-context'],
	['hook_additional_context', 'model-context'],
	['instructions', 'model-context'],
	['invoked_skills', 'model-context'],
	['mcp_instructions_delta', 'model-context'],
	['model', 'model-context'],
	['nested_memory', 'model-context'],
	['plan_mode_exit', 'divider'],
	['prompt_snapshot', 'model-context'],
	['remote_session_change', 'model-context'],
	['session_context', 'model-context'],
	['session_cron_carry', 'model-context'],
	['silent_turn_reminder', 'model-context'],
	['skill_listing', 'model-context'],
	['task_status', 'background'],
	['thinking_drop', 'model-context'],
	['total_tokens_reminder', 'model-context'],
]);

/** Where a tool's steps land, where that is not a step's line. */
const TOOL_LANDINGS: ReadonlyMap<string, RecordLanding> = new Map([
	['Agent', 'subagent'],
	['AskUserQuestion', 'question'],
	['CronList', 'internal'],
	['ExitPlanMode', 'plan'],
	['ListAgents', 'internal'],
	['Task', 'subagent'],
	['TaskCreate', 'plan'],
	['TaskGet', 'plan'],
	['TaskList', 'plan'],
	['TaskUpdate', 'plan'],
	['TodoWrite', 'plan'],
	['ToolSearch', 'internal'],
]);

const ACTIONS: ReadonlyMap<string, ConversationToolAction> = new Map([
	['Agent', 'subagent'],
	['AskUserQuestion', 'ask'],
	['Bash', 'run'],
	['CronCreate', 'schedule'],
	['CronDelete', 'schedule'],
	['Edit', 'edit'],
	['ExitPlanMode', 'plan'],
	['Glob', 'search'],
	['Grep', 'search'],
	['KillShell', 'stop'],
	['Monitor', 'monitor'],
	['MultiEdit', 'edit'],
	['NotebookEdit', 'edit'],
	['PowerShell', 'run'],
	['Read', 'read'],
	['SendMessage', 'message'],
	['Skill', 'skill'],
	['Task', 'subagent'],
	['TaskCreate', 'plan'],
	['TaskGet', 'plan'],
	['TaskList', 'plan'],
	['TaskStop', 'stop'],
	['TaskUpdate', 'plan'],
	['TodoWrite', 'plan'],
	['WebFetch', 'web'],
	['WebSearch', 'web'],
	['Write', 'edit'],
]);

/** Claude Code's words for a tool that failed, by the cause the view words itself. */
const FAILURE_REASONS: readonly (readonly [RegExp, ConversationFailureReason])[] = [
	[/^(?:File|Path) does not exist|^ENOENT|no such file or directory/u, 'file-not-found'],
	[/^String to replace not found/u, 'text-not-found'],
	[/^Found \d+ matches of the string to replace/u, 'text-ambiguous'],
	[/^File has not been read yet/u, 'not-read'],
	[/^File has been modified since read/u, 'changed-since-read'],
	[/^File content \([^)]*\) exceeds maximum allowed/u, 'file-too-large'],
	[/^No changes to make/u, 'no-change'],
];
/** A tool use that Claude Code's own rules or the permission settings refused to run. */
const BLOCKED = /^(?:Blocked: |Permission for this tool use was denied)/u;
const TIMED_OUT = /^(?:Ripgrep search timed out|Command timed out)/u;

/** The errors Claude Code names, by what the view calls them. */
const ERROR_CAUSES: ReadonlyMap<string, ConversationErrorCause> = new Map([
	['authentication_failed', 'sign-in'],
	['billing_error', 'account'],
	['oauth_org_not_allowed', 'account'],
	['rate_limit', 'usage-limit'],
	['server_error', 'server'],
]);

/** How a background task or subagent ended, as its notice says. */
const TASK_STATES: ReadonlyMap<string, NonNullable<ConversationTaskReport['state']>> = new Map([
	['completed', 'finished'],
	['failed', 'failed'],
	['killed', 'stopped'],
	['stopped', 'stopped'],
]);

/** A subagent that says it is done while what it started itself goes on, after which it reports again. */
const WAITS_FOR_ITS_OWN = /^Agent ".*" is waiting on its own background work/su;
/** What Claude Code says of what an earlier run of it left going, all of which ended with that run. */
const LEFT_BY_EARLIER_RUN = /before the previous session ended/u;

const PLAN_STATUSES: ReadonlyMap<string, ConversationPlanEntry['status']> = new Map([
	['completed', 'completed'],
	['in_progress', 'in-progress'],
]);

const TRIGGERS: ReadonlyMap<string, 'automatic' | 'manual'> = new Map([
	['auto', 'automatic'],
	['manual', 'manual'],
]);

const REJECTED = "The user doesn't want to proceed with this tool use";
/** An address the header may link, which a pull request's is: no other scheme is followed. */
const WEB_ADDRESS = /^https?:\/\//iu;
const INTERRUPTED = '[Request interrupted by user';
/** What comes before the words a person said as they turned a tool use down. */
const FEEDBACK = 'the user said:\n';

/** What allowing a tool use covered, by how long Claude Code records the person granted it for. */
const GRANT_SCOPES: ReadonlyMap<string, ApprovalOption['kind']> = new Map([
	['once', 'allow-once'],
	['session', 'allow-session'],
]);

const optionalString = z.string().optional().catch(undefined);
const optionalNumber = z.number().optional().catch(undefined);
const optionalBoolean = z.boolean().optional().catch(undefined);
const optionalLink = z.string().nullable().optional().catch(undefined);

const claudeRecord = z.object({
	agentId: optionalString,
	aiTitle: optionalString,
	attachment: z.unknown().optional(),
	compactMetadata: z
		.object({ postTokens: optionalNumber, preTokens: optionalNumber, trigger: optionalString })
		.optional()
		.catch(undefined),
	content: z.unknown().optional(),
	commandRun: z.object({ command: optionalString }).optional().catch(undefined),
	customTitle: optionalString,
	cwd: optionalString,
	durationMs: optionalNumber,
	error: optionalString,
	isApiErrorMessage: optionalBoolean,
	isCompactSummary: optionalBoolean,
	isMeta: optionalBoolean,
	isSidechain: optionalBoolean,
	logicalParentUuid: optionalLink,
	message: z.unknown().optional(),
	origin: z.object({ kind: z.string() }).optional().catch(undefined),
	parentUuid: optionalLink,
	permissionDecision: z
		.object({ decision: optionalString, grantScope: optionalString, source: optionalString })
		.optional()
		.catch(undefined),
	quotaLimits: z.object({ resetsAt: optionalNumber }).optional().catch(undefined),
	sessionId: optionalString,
	subtype: optionalString,
	summary: optionalString,
	taskId: optionalString,
	thinkingDurationMs: optionalNumber,
	timestamp: optionalString,
	toolUseResult: z.unknown().optional(),
	type: z.string(),
	uuid: optionalString,
});

type ClaudeRecordValue = z.infer<typeof claudeRecord>;

/** What a `pr-link` record holds besides what every record does, parsed only for those. */
const pullRequestRecord = z.object({ prNumber: optionalNumber, prUrl: optionalString });

/** The pull request a `pr-link` record names, where its address is a web page's; null otherwise. */
function pullRequestOf(value: unknown): ConversationPullRequest | null {
	const parsed = pullRequestRecord.safeParse(value);
	if (!parsed.success) return null;
	const { prNumber, prUrl } = parsed.data;
	if (prUrl === undefined || !WEB_ADDRESS.test(prUrl)) return null;
	return { number: prNumber ?? null, url: prUrl };
}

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
	displayPath: optionalString,
	filename: optionalString,
	hookName: optionalString,
	prompt: z.unknown().optional(),
	toolUseID: optionalString,
	type: z.string(),
});

const toolInput = z.object({
	command: optionalString,
	content: optionalString,
	cron: optionalString,
	description: optionalString,
	effort: optionalString,
	file_path: optionalString,
	glob: optionalString,
	id: optionalString,
	message: optionalString,
	model: optionalString,
	new_string: optionalString,
	notebook_path: optionalString,
	old_string: optionalString,
	path: optionalString,
	pattern: optionalString,
	prompt: optionalString,
	query: optionalString,
	recipient: optionalString,
	run_in_background: z.union([z.boolean(), z.string()]).optional().catch(undefined),
	shell_id: optionalString,
	skill: optionalString,
	subagent_type: optionalString,
	summary: optionalString,
	task_id: optionalString,
	to: optionalString,
	todos: z
		.array(z.object({ content: z.string(), status: z.string() }))
		.optional()
		.catch(undefined),
	url: optionalString,
});

type ToolInput = z.infer<typeof toolInput>;

/** The questions `AskUserQuestion` puts to the person. */
const askedQuestions = z.object({
	questions: z
		.array(
			z.object({
				header: optionalString,
				multiSelect: optionalBoolean,
				options: z
					.array(
						z.object({ description: optionalString, label: z.string(), preview: optionalString }),
					)
					.catch([]),
				question: z.string(),
			}),
		)
		.min(1),
});
/** The answers to `AskUserQuestion`, by the words of each question, with the notes the person added. */
const answeredQuestions = z.object({
	annotations: z
		.record(z.string(), z.object({ notes: optionalString }).catch({}))
		.optional()
		.catch(undefined),
	answers: z.record(z.string(), z.string()),
});

const hunkLines = z.array(z.object({ lines: z.array(z.string()) }));
const commandResult = z.object({
	backgroundTaskId: optionalString,
	interrupted: optionalBoolean,
	persistedOutputPath: optionalString,
	returnCodeInterpretation: optionalString,
});
const readResult = z.object({
	file: z.object({
		numLines: optionalNumber,
		startLine: optionalNumber,
		totalLines: optionalNumber,
		truncatedByTokenCap: optionalBoolean,
	}),
});
const messageResult = z.object({ resumedAgentId: optionalString, revivedAgentId: optionalString });
const stopResult = z.object({
	command: optionalString,
	task_id: optionalString,
	task_type: optionalString,
});
/** A schedule, as the call that sets it, a list of them, or a run that takes them over states it. */
const cronJob = z.object({
	createdAt: optionalNumber,
	humanSchedule: optionalString,
	id: z.string(),
	maxAgeMs: optionalNumber,
	nextFireAt: optionalNumber,
	prompt: optionalString,
	recurring: optionalBoolean,
});
const cronList = z.object({ jobs: z.array(cronJob) });
const cronCarry = z.object({
	ended: z.array(z.string()).catch([]),
	tasks: z.array(cronJob).catch([]),
});
const monitorResult = z.object({
	persistent: optionalBoolean,
	taskId: optionalString,
	timeoutMs: optionalNumber,
});
const taskStatus = z.object({
	description: optionalString,
	status: z.string(),
	taskId: z.string(),
	taskType: optionalString,
});
const fetchResult = z.object({ code: optionalNumber, url: optionalString });
const webSearchResult = z.object({ results: z.array(z.unknown()).catch([]) });
const webSearchHits = z.object({
	content: z.array(z.object({ title: optionalString, url: z.string() })).catch([]),
});
const fileResult = z.object({
	content: optionalString,
	filePath: optionalString,
	structuredPatch: z.unknown().optional(),
	type: optionalString,
});
const searchResult = z.object({
	numFiles: optionalNumber,
	numLines: optionalNumber,
	numMatches: optionalNumber,
});
const agentResult = z.object({
	agentId: optionalString,
	content: z.unknown().optional(),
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

/** What a person's text in a user record is to the conversation, with its type as the census counts it. */
type UserText = { readonly type: string } & (
	| { readonly kind: 'hidden' }
	| { readonly kind: 'interrupt' }
	| { readonly kind: 'notice'; readonly text: string; readonly topic: ConversationNoticeTopic }
	| { readonly kind: 'prompt'; readonly text: string; readonly via: 'command' | 'shell' | 'typed' }
	| { readonly kind: 'shell-output'; readonly text: string }
);

const ORIGIN_TOPICS: ReadonlyMap<string, ConversationNoticeTopic> = new Map([
	['auto-continuation', 'system'],
	['peer', 'message'],
	['task-notification', 'task'],
]);

function userText(text: string, origin: string | undefined): UserText {
	if (text.startsWith(INTERRUPTED)) return { kind: 'interrupt', type: 'user/interrupt' };
	if (origin !== undefined && origin !== 'human') {
		const topic = ORIGIN_TOPICS.get(origin) ?? 'system';
		return {
			kind: 'notice',
			text: topic === 'task' ? taskSummary(text) : text,
			topic,
			type: `user/origin/${origin}`,
		};
	}
	const command = taggedText(text, 'command-name');
	if (command !== null) {
		const args = taggedText(text, 'command-args') ?? '';
		return {
			kind: 'prompt',
			text: `${command} ${args}`.trim(),
			type: 'user/command',
			via: 'command',
		};
	}
	const shell = taggedText(text, 'bash-input');
	if (shell !== null) {
		return { kind: 'prompt', text: shell, type: 'user/bash-input', via: 'shell' };
	}
	const shellOutput = [taggedText(text, 'bash-stdout'), taggedText(text, 'bash-stderr')].filter(
		(part): part is string => part !== null && part !== '',
	);
	if (shellOutput.length > 0) {
		return { kind: 'shell-output', text: shellOutput.join('\n'), type: 'user/bash-output' };
	}
	const output = [
		taggedText(text, 'local-command-stdout'),
		taggedText(text, 'local-command-stderr'),
	].filter((part): part is string => part !== null && part !== '');
	if (output.length > 0) {
		return {
			kind: 'notice',
			text: output.join('\n'),
			topic: 'command',
			type: 'user/command-output',
		};
	}
	if (text.includes('<local-command-stdout>') || text.includes('<bash-stdout>')) {
		return { kind: 'hidden', type: 'user/command-output' };
	}
	if (text.startsWith('<local-command-caveat>') || text.startsWith('Caveat: ')) {
		return { kind: 'hidden', type: 'user/caveat' };
	}
	return { kind: 'prompt', text, type: 'user/text', via: 'typed' };
}

/** How the census names a tool: an MCP server's tools as one. */
function censusToolName(name: string): string {
	return name.startsWith('mcp__') ? 'mcp' : name;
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

/** The error a tool returned, without the tags Claude Code wraps it in. */
function toolError(output: string): string {
	return output
		.replace(/^\s*<tool_use_error>/u, '')
		.replace(/<\/tool_use_error>\s*$/u, '')
		.trim();
}

/** The questions an `AskUserQuestion` call puts to the person; null where its input says none. */
function claudeQuestions(input: unknown): ConversationQuestion[] | null {
	const parsed = askedQuestions.safeParse(input);
	if (!parsed.success) return null;
	return parsed.data.questions.map((question, index) => ({
		allowsNote: true,
		allowsOther: true,
		header: question.header ?? null,
		id: String(index),
		multiple: question.multiSelect === true,
		options: question.options.map((option, place) => ({
			description: option.description ?? null,
			id: String(place),
			label: option.label,
			preview: option.preview ?? null,
			recommended: false,
		})),
		title: question.question,
	}));
}

/** The words a person said as they turned a tool use down; null where they said none. */
function feedbackOf(output: string): string | null {
	const at = output.indexOf(FEEDBACK);
	if (at < 0) return null;
	const said = output.slice(at + FEEDBACK.length).trim();
	return said === '' ? null : said;
}

/**
 * The answers as Claude Code words them where its record keeps no other: each question in quotes,
 * an equals sign and the answer in quotes, the last answer closing at the last quote; null where
 * the words do not hold every question.
 */
function spokenAnswers(
	output: string,
	questions: readonly ConversationQuestion[],
): ReadonlyMap<string, string> | null {
	const answers = new Map<string, string>();
	let from = 0;
	for (const [index, { title }] of questions.entries()) {
		const key = `"${title}"="`;
		const start = output.indexOf(key, from);
		if (start < 0) return null;
		const valueStart = start + key.length;
		const next = questions[index + 1];
		const end =
			next === undefined
				? output.lastIndexOf('"')
				: output.indexOf(`", "${next.title}"="`, valueStart);
		if (end < valueStart) return null;
		answers.set(title, output.slice(valueStart, end));
		from = end;
	}
	return answers;
}

/**
 * What became of the questions of an `AskUserQuestion` call, as its result says: answered, by the
 * words of each question, turned down with or without words of the person's own, or failed before
 * anyone was asked. Answers the result does not let Orchbee read were given in the terminal.
 */
function settledQuestions(
	questions: readonly ConversationQuestion[],
	result: unknown,
	output: string,
	status: ConversationToolStatus,
): QuestionsSettled | 'failed' {
	if (status === 'denied') return { answers: [], note: feedbackOf(output), outcome: 'dismissed' };
	if (status === 'interrupted') return { answers: [], note: null, outcome: 'dismissed' };
	if (status !== 'succeeded') return 'failed';
	const answered = answeredQuestions.safeParse(result);
	const spoken = answered.success ? null : spokenAnswers(output, questions);
	if (!answered.success && spoken === null) {
		return { answers: [], note: null, outcome: 'elsewhere' };
	}
	const answers = questions.flatMap((question) => {
		const text = answered.success
			? answered.data.answers[question.title]
			: spoken?.get(question.title);
		if (text === undefined) return [];
		const note = answered.success
			? (answered.data.annotations?.[question.title]?.notes ?? null)
			: null;
		return [recordedAnswer(question, text, note)];
	});
	return { answers, note: null, outcome: 'answered' };
}

/** Why a tool failed, from the error Claude Code returned for it. */
function failureOf(error: string): ConversationStepFailure {
	const reason = FAILURE_REASONS.find(([pattern]) => pattern.test(error))?.[1] ?? null;
	const status = /status code (\d{3})/u.exec(error)?.[1];
	return {
		httpStatus: status === undefined ? null : Number(status),
		reason,
		text: firstLine(error).slice(0, 300),
	};
}

/** A time Claude Code wrote in seconds or milliseconds, in milliseconds. */
function epochMilliseconds(value: number | undefined): number | null {
	if (value === undefined) return null;
	return value < 1e12 ? value * 1000 : value;
}

/** What a notice about a background task or subagent says in one line. */
function taskSummary(text: string): string {
	return (
		taggedText(text, 'summary') ??
		taggedText(text, 'event') ??
		firstLine(text.replace(/<[^>]*>/gu, ' ').trim())
	);
}

/** A slash command as Claude Code names it, with its slash. */
function slashCommand(name: string | undefined): string | null {
	if (name === undefined || name === '') return null;
	return name.startsWith('/') ? name : `/${name}`;
}

/** The images a tool's result holds, by where each sits in the record. */
function resultImages(
	line: JsonlLine,
	content: unknown,
	path: readonly (number | string)[],
): ConversationImage[] {
	if (!Array.isArray(content)) return [];
	const images: ConversationImage[] = [];
	content.forEach((block: unknown, index) => {
		const image = imageBlock.safeParse(block);
		if (!image.success) return;
		images.push({
			kind: 'content',
			mediaType: image.data.source.media_type,
			reference: {
				token: encodeContentToken({
					end: line.end,
					mode: 'image',
					path: [...path, index],
					start: line.start,
				}),
			},
		});
	});
	return images;
}

/** The other Agent or background task a step stands for, as a notice about it names it. */
function targetOf(step: DraftToolStep): ConversationTarget {
	if (step.subagent !== null) {
		return {
			id: step.subagent.conversation?.id ?? null,
			kind: 'subagent',
			name: step.subagent.name ?? step.subject,
		};
	}
	if (step.target !== null) return step.target;
	return {
		id: step.backgroundId,
		kind: 'task',
		name: step.command === null ? step.subject : firstLine(step.command.commandLine),
	};
}

/** A subagent's state from a report that it ended. */
const ENDED_SUBAGENTS: ReadonlyMap<
	NonNullable<ConversationTaskReport['state']>,
	ConversationSubagent['state']
> = new Map([
	['failed', 'failed'],
	['finished', 'finished'],
	['stopped', 'stopped'],
]);

/**
 * A person's message split at the blocks they pasted, with its text as the line holds it at `path`;
 * empty where they pasted none.
 */
function messageParts(
	line: JsonlLine,
	text: string,
	path: readonly (number | string)[],
): ConversationMessagePart[] {
	const blocks = pastedBlocks(text);
	if (blocks.length === 0) return [];
	const parts: ConversationMessagePart[] = [];
	let at = 0;
	const typed = (end: number): void => {
		const part = text.slice(at, end).trim();
		if (part !== '') parts.push({ kind: 'typed', text: detached(part) });
	};
	blocks.forEach((block, index) => {
		typed(block.start);
		parts.push({
			kind: 'pasted',
			lines: lineCount(block.text),
			text: lineText(line, block.text, [...path, index], 'pasted', TEXT_LIMITS.prompt),
		});
		at = block.end;
	});
	typed(text.length);
	return parts;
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
	readonly #census = new RecordCensus();
	readonly #context: TranscriptContext;
	readonly #records: ClaudeRecord[] = [];
	readonly #resolved = new Set<ConversationItem>();
	readonly #seen = new Set<string>();
	readonly #steps = new Map<string, DraftToolStep>();
	readonly #stepTimes = new Map<DraftToolStep, number>();
	/** The steps that put questions to the person, which show as the record of what became of them. */
	readonly #questions = new Map<ConversationItem, QuestionCall>();
	/** What the person answered when a step waited for their approval, by the step. */
	readonly #approvals = new Map<ConversationItem, ConversationRequestRecord>();
	/** Background commands, monitors and subagents, by the id the notices about them name. */
	readonly #tasks = new Map<string, DraftToolStep>();
	/** Subagents by their conversation's id, which a message that wakes one names. */
	readonly #subagents = new Map<string, DraftToolStep>();
	/** What goes on in the background, by the same ids, and schedules by theirs. */
	readonly #background = new BackgroundTasks();
	/** The schedules that fire again and again, by their ids. */
	readonly #recurring = new Set<string>();
	/** The person's messages by the records a file they attached may follow: theirs and each file's. */
	readonly #attaching = new Map<string, DraftUserMessage>();
	/** The shell command a person ran, until its output arrives. */
	#shell: DraftUserMessage | null = null;
	/** The slash command a person ran, until its output arrives. */
	#command: string | null = null;
	#aiTitle: string | null = null;
	#customTitle: string | null = null;
	#id: string | null = null;
	#parent: ConversationLink | null = null;
	#pullRequest: ConversationPullRequest | null = null;
	#summaryTitle: string | null = null;
	#workspace: string | null = null;

	constructor(context: TranscriptContext) {
		this.#context = context;
	}

	read(line: JsonlLine): void {
		const named = /^\{"type":"([^"]+)"/u.exec(line.text.slice(0, 64))?.[1];
		const bookkeeping = named === undefined ? undefined : BOOKKEEPING.get(named);
		if (named !== undefined && bookkeeping !== undefined) {
			this.#census.count(named, bookkeeping);
			return;
		}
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
			if (this.#seen.has(record.uuid)) {
				this.#census.count(record.type, 'duplicate');
				return;
			}
			this.#seen.add(record.uuid);
		}
		// A subagent's records name its own id, and the session that started it as theirs.
		if (record.agentId !== undefined) {
			this.#id ??= record.agentId;
			if (record.sessionId !== undefined) this.#parent ??= { id: record.sessionId };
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
				this.#census.count(record.type, 'header');
				this.#aiTitle = record.aiTitle ?? this.#aiTitle;
				break;
			case 'custom-title':
				this.#census.count(record.type, 'header');
				this.#customTitle = record.customTitle ?? this.#customTitle;
				break;
			case 'summary':
				this.#census.count(record.type, 'header');
				this.#summaryTitle = record.summary ?? this.#summaryTitle;
				break;
			// The pull request the conversation opened, which the header links.
			case 'pr-link':
				this.#census.count(record.type, 'header');
				this.#pullRequest = pullRequestOf(value) ?? this.#pullRequest;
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
						origin: null,
						separator: 'rewind',
						settings: [],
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
				else if (stopped.has(turn) || quietTurn(turn)) turn.ending = 'completed';
				else if (!last) turn.ending = leftTurnEnding(turn);
			} else if (turn.ending === 'completed' && lastItem?.kind === 'error') {
				turn.ending = 'failed';
			}
			placeRequests(turn, this.#questions, this.#approvals);
			// One in the background goes on after the turn, and Claude Code reports each that ends.
			settleUnresolvedSteps(turn, this.#resolved, ({ conversation }) =>
				conversation === null ? false : this.#background.get(conversation.id) !== undefined,
			);
		};
		for (const { assembler, separator } of rewindSeparators) {
			separator.turns = assembler
				.finish((turn) => settle(turn, false))
				.filter((entry) => entry.kind === 'turn');
		}
		const entries = main.finish(settle);
		return {
			background: this.#background.list(),
			entries,
			id: this.#id ?? this.#context.id ?? 'claude-code',
			lastStep: null,
			parent: this.#parent,
			pullRequest: this.#pullRequest,
			source: 'claude-code',
			title: this.#customTitle ?? this.#aiTitle ?? this.#summaryTitle ?? this.#context.title,
			truncatedStart: this.#context.partial,
			workspace: this.#workspace ?? this.#context.workspace,
		};
	}

	census(): readonly CensusEntry[] {
		return this.#census.entries();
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
		mode: 'json' | 'line' | 'record',
		path: readonly (number | string)[] = [],
		id = `u${String(line.start)}`,
	): { readonly kind: 'unrecognized'; readonly record: ConversationUnrecognized } {
		this.#census.count(typeName, 'unrecognized');
		return {
			kind: 'unrecognized',
			record: {
				id,
				record: { token: encodeContentToken({ end: line.end, mode, path, start: line.start }) },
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
					assembler.add(noticeItem(event.id, record.time, 'recap', event.text));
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
			case 'separator': {
				// Each finish puts the turns together again from the same events, so the summary a later
				// record gives a compaction goes into a copy.
				const { compaction } = event.separator;
				assembler.separate({
					...event.separator,
					compaction: compaction === null ? null : { ...compaction },
				});
				return;
			}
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
		if (record.isMeta === true) {
			this.#census.count('user/meta', 'model-context');
			return false;
		}
		const message = userMessage.safeParse(record.message);
		if (!message.success) {
			events.push(this.#unrecognized(line, 'user', 'record'));
			return false;
		}
		const { content } = message.data;
		if (record.isCompactSummary === true) {
			this.#census.count('user/compact-summary', 'divider');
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
				this.#census.count('user/tool_result', 'details');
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
				this.#census.count('user/image', 'message');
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
		const path = ['message', 'content'];
		switch (classified.kind) {
			case 'hidden':
				this.#census.count(
					classified.type,
					classified.type === 'user/caveat' ? 'model-context' : 'internal',
				);
				return false;
			case 'interrupt':
				this.#census.count(classified.type, 'fold');
				events.push({ kind: 'interrupt' });
				return false;
			case 'notice': {
				const { text, topic } = classified;
				this.#census.count(
					classified.type,
					topic === 'command' || topic === 'system' ? 'notice' : 'trigger',
				);
				let notice: ConversationNotice;
				if (topic === 'task') {
					notice = noticeItem(id, time, topic, inlineText(text), {
						task: this.#taskReport(line, joined, path, time),
					});
				} else if (topic === 'command') {
					const command = this.#command;
					this.#command = null;
					const tags = 'local-command-stdout|local-command-stderr';
					notice = noticeItem(
						id,
						time,
						topic,
						lineText(line, text, [...path, tags], 'tag', TEXT_LIMITS.notice),
						{ command },
					);
				} else {
					notice = noticeItem(
						id,
						time,
						topic,
						this.#ownText(line, text, joined, TEXT_LIMITS.notice),
					);
				}
				events.push({ item: notice, kind: 'item' });
				return false;
			}
			case 'prompt': {
				this.#census.count(classified.type, 'message');
				const { via } = classified;
				const text =
					via === 'typed'
						? lineText(line, joined, path, 'text', TEXT_LIMITS.prompt)
						: inlineText(classified.text);
				const prompt = userMessageItem(id, time, text, via, images);
				if (via === 'typed') prompt.parts = messageParts(line, joined, path);
				if (via === 'command') this.#command = classified.text.split(' ', 1)[0] ?? null;
				this.#shell = via === 'shell' ? prompt : null;
				if (record.uuid !== undefined) this.#attaching.set(record.uuid, prompt);
				events.push({ id, kind: 'prompt', message: prompt });
				return origin === undefined || origin === 'human';
			}
			case 'shell-output': {
				const shell = this.#shell;
				this.#shell = null;
				const output = lineText(
					line,
					classified.text,
					[...path, 'bash-stdout|bash-stderr'],
					'tag',
					TEXT_LIMITS.output,
				);
				if (shell === null) {
					this.#census.count(classified.type, 'notice');
					events.push({ item: noticeItem(id, time, 'command', output), kind: 'item' });
				} else {
					this.#census.count(classified.type, 'message');
					shell.output = output;
				}
				return false;
			}
		}
	}

	/**
	 * What a notice about a background task or subagent reports, which also settles the subagent's
	 * card where the notice says how it ended.
	 */
	#taskReport(
		line: JsonlLine,
		text: string,
		path: readonly (number | string)[],
		time: number | null,
	): ConversationTaskReport {
		const callId = taggedText(text, 'tool-use-id');
		const taskId = taggedText(text, 'task-id');
		const summary = taggedText(text, 'summary') ?? '';
		const state = WAITS_FOR_ITS_OWN.test(summary)
			? null
			: (TASK_STATES.get(taggedText(text, 'status') ?? '') ?? null);
		if (LEFT_BY_EARLIER_RUN.test(summary)) this.#endRun();
		const resultText = taggedText(text, 'result');
		const result =
			resultText === null || resultText === ''
				? null
				: lineText(line, resultText, [...path, 'result'], 'tag', TEXT_LIMITS.reply);
		let step =
			(callId === null ? undefined : this.#steps.get(callId)) ??
			(taskId === null ? undefined : this.#tasks.get(taskId));
		// A message that woke a subagent up reports on the subagent's own card.
		const woken = step?.subagent === null ? step.target : null;
		if (woken?.kind === 'subagent' && woken.id !== null) {
			step = this.#subagents.get(woken.id) ?? step;
		}
		const ended = state === null ? undefined : ENDED_SUBAGENTS.get(state);
		if (step !== undefined && step.subagent !== null && ended !== undefined) {
			step.subagent = { ...step.subagent, result: result ?? step.subagent.result };
			subagentStands(step, ended, time);
		}
		const reported = taskId ?? step?.backgroundId ?? step?.subagent?.conversation?.id;
		if (state !== null && reported !== undefined && reported !== null) {
			this.#background.end(reported);
		}
		const exit = /exit code (\d+)/iu.exec(summary)?.[1];
		return {
			command: taskCommand(step),
			exitCode: exit === undefined ? null : Number(exit),
			result,
			state,
			target: step === undefined ? null : targetOf(step),
		};
	}

	/** Ends all that a run of Claude Code had going but its schedules, as the next run says of it. */
	#endRun(): void {
		this.#background.endWhere(({ kind }) => kind !== 'schedule' && kind !== 'subagent');
		this.#endSubagents();
	}

	/** Ends every subagent in the background, as when the person stops them all. */
	#endSubagents(): void {
		for (const { id, kind } of this.#background.list()) {
			if (kind !== 'subagent') continue;
			this.#background.end(id);
			const card = this.#subagents.get(id);
			if (card !== undefined && card.subagent !== null && subagentOnItsWay(card.subagent)) {
				subagentStands(card, 'stopped', null);
			}
		}
	}

	/** A schedule as a record states it: among the background tasks from now on, or brought up to date. */
	#scheduled(job: z.infer<typeof cronJob>, step: DraftToolStep | null): void {
		const { id } = job;
		const known = this.#background.get(id);
		if (step !== null) this.#tasks.set(id, step);
		if (job.recurring === true) this.#recurring.add(id);
		const startedAt = known?.startedAt ?? job.createdAt ?? step?.time ?? null;
		this.#background.start(id, {
			endsAt:
				job.maxAgeMs === undefined || startedAt === null
					? (known?.endsAt ?? null)
					: startedAt + job.maxAgeMs,
			kind: 'schedule',
			nextFireAt: job.nextFireAt ?? known?.nextFireAt ?? null,
			startedAt,
			stepId: step?.id ?? known?.stepId ?? null,
			title: known?.title ?? step?.subject ?? firstLine(job.prompt ?? ''),
		});
	}

	/** Takes note that a schedule fired: one that fires again says only then when it does next. */
	#fired(id: string): void {
		const set = this.#background.get(id);
		if (set === undefined) return;
		if (this.#recurring.has(id)) this.#background.start(id, { ...set, nextFireAt: null });
		else this.#background.end(id);
	}

	/** Puts a subagent in the background, at work from `time`. */
	#subagentAtWork(id: string, name: string | null, stepId: string, time: number | null): void {
		this.#background.start(id, {
			conversation: { id },
			kind: 'subagent',
			startedAt: time,
			stepId,
			title: name ?? '',
		});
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
				this.#census.count('assistant/thinking', 'thinking');
				const text = thinking.data.thinking;
				events.push({
					item: {
						durationMs: record.thinkingDurationMs ?? null,
						heading: false,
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
				this.#census.count('assistant/text', record.isApiErrorMessage === true ? 'error' : 'text');
				if (text.data.text.trim() === '') return;
				const shown = lineText(line, text.data.text, [...path, 'text'], 'text', TEXT_LIMITS.reply);
				if (record.isApiErrorMessage === true) {
					const cause =
						message.data.stop_reason === 'refusal'
							? 'refused'
							: (ERROR_CAUSES.get(record.error ?? '') ?? errorCause(text.data.text));
					const resetsAt = epochMilliseconds(record.quotaLimits?.resetsAt);
					events.push({ item: errorItem(id, time, shown, cause, resetsAt), kind: 'item' });
				} else {
					events.push({
						item: { id, kind: 'assistant-message', role: null, text: shown, time, writing: false },
						kind: 'item',
					});
				}
				return;
			}
			const toolUse = toolUseBlock.safeParse(block);
			if (toolUse.success) {
				const { name } = toolUse.data;
				this.#census.count(
					`assistant/tool_use/${censusToolName(name)}`,
					TOOL_LANDINGS.get(name) ?? 'step',
				);
				const step = this.#toolUse(toolUse.data, line, [...path, 'input'], id, time);
				if (step !== null) events.push({ item: step, kind: 'item' });
				return;
			}
			const typed = typedBlock.safeParse(block);
			if (typed.success && typed.data.type === 'redacted_thinking') {
				this.#census.count('assistant/redacted_thinking', 'thinking');
				events.push({
					item: { durationMs: null, heading: false, id, kind: 'thinking', text: null, time },
					kind: 'item',
				});
				return;
			}
			const typeName = `assistant/${typed.success ? typed.data.type : 'block'}`;
			events.push(this.#unrecognized(line, typeName, 'json', path, `u${id}`));
		});
		const stopReason = message.data.stop_reason;
		if (stopReason === 'end_turn') events.push({ kind: 'stop' });
		// The model stopped at its length limit: what it wrote is all there is of the answer.
		if (stopReason === 'max_tokens' && record.isApiErrorMessage !== true) {
			const id = `${String(line.start)}.cut`;
			events.push({ item: errorItem(id, time, inlineText(''), 'cut-off'), kind: 'item' });
		}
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
		const step = toolStep(id, time, action, name, toolSubject(input));
		const json = block.input === undefined ? '' : JSON.stringify(block.input, null, 2);
		if (json !== '') step.input = lineText(line, json, inputPath, 'json', TEXT_LIMITS.input);
		const markdown = (key: string, value: string | undefined): ConversationText | null =>
			value === undefined || value.trim() === ''
				? null
				: lineText(line, value, [...inputPath, key], 'text', TEXT_LIMITS.reply);
		switch (action) {
			case 'monitor':
				step.command = stepCommand(input.command ?? '', null);
				step.subject = input.description ?? step.subject;
				break;
			case 'mcp': {
				const [, server = null] = name.split('__');
				step.server = server;
				break;
			}
			case 'message': {
				const key = input.message === undefined ? 'content' : 'message';
				const text = markdown(key, input.message ?? input.content);
				step.message = text === null ? null : { task: false, text };
				const to = input.to ?? input.recipient ?? null;
				const card = to === null ? undefined : this.#subagents.get(to);
				step.target = {
					id: card === undefined ? null : to,
					kind: 'subagent',
					name: card?.subagent?.name ?? to,
				};
				break;
			}
			case 'run':
				step.command = stepCommand(input.command ?? '', null, input.description ?? null);
				break;
			case 'schedule':
				if (name === 'CronDelete') {
					step.schedule = { afterMs: null, change: 'cancelled', description: null };
					step.target = { id: input.id ?? null, kind: 'task', name: null };
				} else {
					step.schedule = { afterMs: null, change: 'set', description: input.cron ?? null };
				}
				break;
			case 'search':
				step.scope = input.path ?? input.glob ?? null;
				break;
			case 'stop':
				step.target = { id: input.task_id ?? input.shell_id ?? null, kind: 'task', name: null };
				break;
			case 'subagent':
				step.subagent = startedSubagent(input.description ?? null, {
					agentType: input.subagent_type ?? null,
					background: input.run_in_background === true || input.run_in_background === 'true',
					effort: input.effort ?? null,
					model: input.model ?? null,
					since: time,
					task: markdown('prompt', input.prompt),
				});
				break;
			default:
				break;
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
		const questions = name === 'AskUserQuestion' ? claudeQuestions(block.input) : null;
		if (questions !== null) {
			this.#questions.set(step, { blocking: true, questions, settled: null, step });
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
		step.images = resultImages(line, block.content, outputPath);
		const started = this.#stepTimes.get(step);
		if (started !== undefined && time !== null) step.durationMs = Math.max(0, time - started);
		let status: ConversationToolStatus = 'succeeded';
		if (output.startsWith(REJECTED) || record.permissionDecision?.decision === 'reject') {
			status = 'denied';
		} else if (output.startsWith(INTERRUPTED)) {
			status = 'interrupted';
		} else if (block.is_error === true) {
			const error = toolError(output);
			if (BLOCKED.test(error)) {
				status = 'blocked';
				const reason = firstLine(error.replace(/^Blocked: /u, '')).slice(0, 300);
				step.failure = { httpStatus: null, reason: null, text: reason };
			} else if (TIMED_OUT.test(error)) {
				status = 'timed-out';
			} else {
				status = 'failed';
				if (step.action !== 'run') step.failure = failureOf(error);
			}
		}
		const result = record.toolUseResult;
		const command = commandResult.safeParse(result);
		if (command.success && command.data.interrupted === true) status = 'interrupted';
		if (step.command !== null && step.action === 'run') {
			status = this.#commandResult(step, command.success ? command.data : null, output, status);
		}
		switch (step.action) {
			case 'edit':
				if (status === 'succeeded') this.#fileResult(step, result, line);
				break;
			case 'message':
				this.#messageResult(step, result);
				break;
			case 'monitor': {
				const monitor = monitorResult.safeParse(result);
				if (monitor.success && monitor.data.taskId !== undefined) {
					const { persistent, taskId, timeoutMs } = monitor.data;
					step.backgroundId = taskId;
					this.#tasks.set(taskId, step);
					// Claude Code stops one at its limit, and often leaves the stop out of the record.
					const limited = persistent !== true && timeoutMs !== undefined && step.time !== null;
					this.#background.start(taskId, {
						endsAt: limited ? (step.time ?? 0) + timeoutMs : null,
						kind: 'monitor',
						startedAt: step.time,
						stepId: step.id,
						title: step.subject ?? '',
					});
				}
				break;
			}
			case 'read':
				this.#readResult(step, result);
				break;
			case 'schedule': {
				if (step.schedule?.change === 'cancelled') {
					const cancelled = step.target?.id ?? null;
					if (status === 'succeeded' && cancelled !== null) this.#background.end(cancelled);
					break;
				}
				const cron = cronJob.safeParse(result);
				if (!cron.success) break;
				const description = cron.data.humanSchedule;
				if (description !== undefined) {
					step.schedule = { afterMs: null, change: 'set', description };
				}
				this.#scheduled(cron.data, step);
				break;
			}
			case 'search': {
				const search = searchResult.safeParse(result);
				if (search.success) {
					const { numFiles, numLines, numMatches } = search.data;
					step.matches = numMatches ?? numLines ?? numFiles ?? null;
				}
				break;
			}
			case 'stop':
				this.#stopResult(step, result);
				break;
			case 'web':
				status = this.#webResult(step, result, status);
				break;
			default:
				if (step.toolName === 'CronList') this.#listedSchedules(result);
				break;
		}
		if (step.subagent !== null) status = this.#agentResult(step, result, status, line);
		step.status = status;
		const asked = this.#questions.get(step);
		if (asked !== undefined) {
			asked.settled = settledQuestions(asked.questions, result, output, status);
		} else if (step.action !== 'plan' && TOOL_LANDINGS.get(step.toolName) !== 'question') {
			// A question's or a plan's own prompt is no approval of a step.
			this.#approval(step, record, output);
		}
	}

	/**
	 * What the person answered when a step waited for their approval, where its result records it:
	 * allowed once or for the session, or turned down, with the words they said as they did.
	 */
	#approval(step: DraftToolStep, record: ClaudeRecordValue, output: string): void {
		const decision = record.permissionDecision;
		let option: ApprovalOption | null = null;
		let note: string | null = null;
		if (output.startsWith(REJECTED)) {
			note = feedbackOf(output);
			option = recordedOption(note === null ? 'reject' : 'reject-with-feedback');
		} else if (decision?.source === 'user_reject') {
			option = recordedOption('reject');
		} else if (decision?.source === 'user_temporary' && decision.decision === 'accept') {
			const kind = GRANT_SCOPES.get(decision.grantScope ?? '');
			option = kind === undefined ? null : recordedOption(kind);
		}
		if (option === null) return;
		this.#census.count('user/tool_result/approval', 'approval');
		this.#approvals.set(step, {
			blocking: true,
			id: `${step.id}.approval`,
			kind: 'request',
			origin: OWN_AGENT,
			outcome: 'answered',
			request: { kind: 'approval', note, option, subject: approvalSubject(step) },
			time: step.time,
		});
	}

	/** What a command's result says: its exit code, and where it went on in the background. */
	#commandResult(
		step: DraftToolStep,
		data: z.infer<typeof commandResult> | null,
		output: string,
		status: ConversationToolStatus,
	): ConversationToolStatus {
		const command = step.command;
		if (command === null) return status;
		let settled = status;
		const backgroundId = data?.backgroundTaskId;
		if (backgroundId !== undefined) {
			settled = 'background';
			step.backgroundId = backgroundId;
			this.#tasks.set(backgroundId, step);
			this.#background.start(backgroundId, {
				kind: 'command',
				startedAt: step.time,
				stepId: step.id,
				title: firstLine(command.commandLine),
			});
		}
		const saved = data?.persistedOutputPath;
		if (saved !== undefined) step.outputCut = { kind: 'file', path: saved };
		const exitNote = data?.returnCodeInterpretation ?? null;
		const exit = /^Exit code (\d+)/u.exec(output)?.[1];
		let exitCode: number | null = null;
		if (exit !== undefined) exitCode = Number(exit);
		else if (settled === 'succeeded' && exitNote === null) exitCode = 0;
		step.command = { ...command, exitCode, exitNote };
		return settled;
	}

	/** The lines a read took, where it took only some of the file. */
	#readResult(step: DraftToolStep, result: unknown): void {
		const read = readResult.safeParse(result);
		if (!read.success) return;
		const { numLines, startLine, totalLines } = read.data.file;
		if (numLines === undefined || startLine === undefined || totalLines === undefined) return;
		if (numLines > 0 && numLines < totalLines) {
			step.readRange = { end: startLine + numLines - 1, kind: 'lines', start: startLine };
		}
	}

	/** Which subagent a message went to, waking it up again where it had ended. */
	#messageResult(step: DraftToolStep, result: unknown): void {
		const sent = messageResult.safeParse(result);
		if (!sent.success) return;
		const woken = sent.data.resumedAgentId ?? sent.data.revivedAgentId;
		if (woken === undefined) return;
		const card = this.#subagents.get(woken);
		step.target = {
			id: woken,
			kind: 'subagent',
			name: card?.subagent?.name ?? step.target?.name ?? null,
		};
		if (card !== undefined) subagentWorks(card, step.time);
		this.#subagentAtWork(woken, step.target.name, card?.id ?? step.id, step.time);
	}

	/** The schedules Claude Code lists, which leaves out every one that ended. */
	#listedSchedules(result: unknown): void {
		const listed = cronList.safeParse(result);
		if (!listed.success) return;
		const { jobs } = listed.data;
		const ids = new Set(jobs.map(({ id }) => id));
		this.#background.endWhere(({ id, kind }) => kind === 'schedule' && !ids.has(id));
		for (const job of jobs) this.#scheduled(job, null);
	}

	/** Which background task or subagent a stop step stopped. */
	#stopResult(step: DraftToolStep, result: unknown): void {
		const stopped = stopResult.safeParse(result);
		if (!stopped.success) return;
		const { command: commandLine, task_id: taskId, task_type: taskType } = stopped.data;
		const id = taskId ?? step.target?.id ?? null;
		if (id !== null) this.#background.end(id);
		const stoppedStep = id === null ? undefined : (this.#subagents.get(id) ?? this.#tasks.get(id));
		const subagent = stoppedStep?.subagent ?? null;
		if (taskType === 'local_agent' || subagent !== null) {
			step.target = { id, kind: 'subagent', name: subagent?.name ?? null };
			return;
		}
		const name = commandLine ?? stoppedStep?.command?.commandLine ?? null;
		step.target = { id, kind: 'task', name: name === null ? null : firstLine(name) };
	}

	/** The pages a web step found or opened, and whether a page it opened failed to load. */
	#webResult(
		step: DraftToolStep,
		result: unknown,
		status: ConversationToolStatus,
	): ConversationToolStatus {
		if (step.toolName === 'WebSearch') {
			const search = webSearchResult.safeParse(result);
			if (!search.success) return status;
			step.sources = search.data.results.flatMap((entry) => {
				const hits = webSearchHits.safeParse(entry);
				if (!hits.success) return [];
				return hits.data.content.map(({ title, url }) => ({ title: title ?? null, url }));
			});
			return status;
		}
		const fetched = fetchResult.safeParse(result);
		const url = (fetched.success ? fetched.data.url : undefined) ?? step.subject;
		if (url !== null) step.sources = [{ title: null, url }];
		const code = fetched.success ? fetched.data.code : undefined;
		if (code === undefined || code < 400) return status;
		step.failure = { httpStatus: code, reason: null, text: null };
		return 'failed';
	}

	/** What a subagent's step says of it: its conversation, and whether it went on in the background. */
	#agentResult(
		step: DraftToolStep,
		result: unknown,
		status: ConversationToolStatus,
		line: JsonlLine,
	): ConversationToolStatus {
		let subagent = step.subagent;
		if (subagent === null) return status;
		let settled = status;
		const agent = agentResult.safeParse(result);
		if (agent.success) {
			const { agentId, content, status: agentStatus, totalDurationMs } = agent.data;
			if (agentId !== undefined) {
				subagent = { ...subagent, conversation: { id: agentId } };
				this.#subagents.set(agentId, step);
				this.#tasks.set(agentId, step);
			}
			if (agentStatus === 'async_launched' || agentStatus === 'forked') {
				settled = 'background';
				subagent = { ...subagent, background: true };
				// The step only started it, which says nothing of how long it works.
				step.durationMs = null;
				if (agentId !== undefined) {
					this.#subagentAtWork(agentId, subagent.name, step.id, step.time);
				}
			} else if (agentStatus === 'completed' && subagentOnItsWay(subagent)) {
				const text = plainText(content);
				const path = ['toolUseResult', 'content'];
				subagent = {
					...subagent,
					result: text.trim() === '' ? null : lineText(line, text, path, 'text', TEXT_LIMITS.reply),
					state: 'finished',
				};
			}
			if (totalDurationMs !== undefined) step.durationMs = totalDurationMs;
		}
		if (subagentOnItsWay(subagent)) {
			if (settled === 'failed') subagent = { ...subagent, state: 'failed' };
			else if (settled !== 'succeeded' && settled !== 'background') {
				subagent = { ...subagent, state: 'stopped' };
			}
		}
		step.subagent = subagent;
		return settled;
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
		const content = plainText(record.content);
		/** A notice in Claude Code's words, with the step that set what it is about, where one did. */
		const notice = (topic: ConversationNoticeTopic, step?: DraftToolStep): void => {
			const text = lineText(
				line,
				content === '' ? (record.subtype ?? '') : content,
				['content'],
				'text',
				TEXT_LIMITS.notice,
			);
			const task: ConversationTaskReport | null =
				step === undefined
					? null
					: {
							command: taskCommand(step),
							exitCode: null,
							result: null,
							state: null,
							target: targetOf(step),
						};
			events.push({ item: noticeItem(id, time, topic, text, { task }), kind: 'item' });
		};
		const type = `system/${record.subtype ?? ''}`;
		switch (record.subtype) {
			case 'turn_duration':
				this.#census.count(type, 'fold');
				events.push({ durationMs: record.durationMs ?? null, kind: 'turn-end' });
				return;
			case 'compact_boundary': {
				this.#census.count(type, 'divider');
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
						origin: null,
						separator: 'compaction',
						settings: [],
						time,
						turns: [],
					},
				});
				return;
			}
			case 'away_summary':
				this.#census.count(type, 'notice');
				notice('recap');
				return;
			case 'local_command': {
				this.#census.count(type, 'notice');
				// The command comes first, and its output names it.
				const named = taggedText(content, 'command-name');
				if (named !== null) {
					this.#command = named;
					return;
				}
				const command = slashCommand(record.commandRun?.command) ?? this.#command;
				this.#command = null;
				const tags = 'local-command-stdout|local-command-stderr';
				const output = [
					taggedText(content, 'local-command-stdout'),
					taggedText(content, 'local-command-stderr'),
				]
					.filter((part): part is string => part !== null && part !== '')
					.join('\n');
				const text =
					output === ''
						? lineText(line, content, ['content'], 'text', TEXT_LIMITS.notice)
						: lineText(line, output, ['content', tags], 'tag', TEXT_LIMITS.notice);
				events.push({ item: noticeItem(id, time, 'command', text, { command }), kind: 'item' });
				return;
			}
			case 'agents_killed':
				this.#census.count(type, 'notice');
				this.#endSubagents();
				notice('subagents-stopped');
				return;
			case 'informational':
				this.#census.count(type, 'notice');
				notice('system');
				return;
			case 'scheduled_task_fire': {
				this.#census.count(type, 'trigger');
				const { taskId } = record;
				const step = taskId === undefined ? undefined : this.#tasks.get(taskId);
				if (taskId !== undefined) this.#fired(taskId);
				notice('schedule', step);
				return;
			}
			default:
				events.push(this.#unrecognized(line, type, 'record'));
		}
	}

	/** The schedules a run took over from the one before, and those that ended in between. */
	#carriedSchedules(attachment: unknown): void {
		const carried = cronCarry.safeParse(attachment);
		if (!carried.success) return;
		for (const id of carried.data.ended) this.#background.end(id);
		for (const job of carried.data.tasks) this.#scheduled(job, null);
	}

	/** How a background task stands, as Claude Code reminds the model of it. */
	#taskStatus(attachment: unknown): void {
		const stated = taskStatus.safeParse(attachment);
		if (!stated.success) return;
		const { description = '', status, taskId: id, taskType } = stated.data;
		if (status !== 'running') {
			this.#background.end(id);
			return;
		}
		if (this.#background.get(id) !== undefined) return;
		const stepId = this.#tasks.get(id)?.id ?? null;
		const agent = taskType === 'local_agent';
		this.#background.start(id, {
			conversation: agent ? { id } : null,
			kind: agent ? 'subagent' : 'command',
			startedAt: null,
			stepId,
			title: firstLine(description),
		});
	}

	#attachment(record: ClaudeRecordValue, line: JsonlLine, events: ClaudeEvent[]): void {
		const parsed = attachmentValue.safeParse(record.attachment);
		if (!parsed.success) {
			events.push(this.#unrecognized(line, 'attachment', 'record'));
			return;
		}
		const attachment = parsed.data;
		const type = `attachment/${attachment.type}`;
		if (attachment.type === 'session_cron_carry') this.#carriedSchedules(record.attachment);
		else if (attachment.type === 'task_status') this.#taskStatus(record.attachment);
		const hidden = HIDDEN_ATTACHMENTS.get(attachment.type);
		if (hidden !== undefined) {
			this.#census.count(type, hidden);
			return;
		}
		const time = recordTime(record.timestamp);
		const id = String(line.start);
		switch (attachment.type) {
			case 'file': {
				// A file the person attached follows their message; one restored after a compaction
				// follows the record of what was compacted, and only the model needs it.
				const parent = record.parentUuid ?? null;
				const message = parent === null ? undefined : this.#attaching.get(parent);
				const path = attachment.displayPath ?? attachment.filename;
				if (message === undefined || path === undefined) {
					this.#census.count(type, 'model-context');
					return;
				}
				this.#census.count(type, 'message');
				if (!message.files.includes(path)) message.files = [...message.files, path];
				if (record.uuid !== undefined) this.#attaching.set(record.uuid, message);
				return;
			}
			case 'hook_system_message': {
				this.#census.count(type, 'notice');
				const text = plainText(attachment.content);
				const shown = lineText(line, text, ['attachment', 'content'], 'text', TEXT_LIMITS.notice);
				events.push({ item: noticeItem(id, time, 'hook', shown), kind: 'item' });
				return;
			}
			case 'queued_command': {
				const text = plainText(attachment.prompt);
				const path = ['attachment', 'prompt'];
				if (attachment.commandMode === 'task-notification') {
					this.#census.count(type, 'trigger');
					const task = this.#taskReport(line, text, path, time);
					const notice = noticeItem(id, time, 'task', inlineText(taskSummary(text)), { task });
					events.push({ item: notice, kind: 'item' });
					return;
				}
				this.#census.count(type, 'message');
				const shown = lineText(line, text, path, 'text', TEXT_LIMITS.prompt);
				const message = userMessageItem(id, time, shown, 'queued');
				message.parts = messageParts(line, text, path);
				if (record.uuid !== undefined) this.#attaching.set(record.uuid, message);
				events.push({ item: message, kind: 'item' });
				return;
			}
			case 'read_truncation_notice': {
				this.#census.count(type, 'step');
				const callId = attachment.toolUseID;
				const step = callId === undefined ? undefined : this.#steps.get(callId);
				if (step !== undefined && step.readRange === null) step.readRange = { kind: 'cut' };
				return;
			}
			default:
				events.push(this.#unrecognized(line, type, 'record'));
		}
	}
}
