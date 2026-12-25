import type {
	AgentConversation,
	ConversationError,
	ConversationErrorCause,
	ConversationImage,
	ConversationItem,
	ConversationNotice,
	ConversationNoticeTopic,
	ConversationSubagent,
	ConversationSubagentState,
	ConversationTaskReport,
	ConversationText,
	ConversationToolAction,
	ConversationToolStatus,
	ConversationToolStep,
	ConversationUserMessage,
} from '../agent-conversation-model';
import type { CensusEntry } from '../agent-conversation-coverage';
import type { DraftToolStep, DraftTurn, DraftUserMessage } from './ConversationAssembler';
import type { JsonlLine } from './jsonl-lines';
import { conversationText, type ContentMode, type TextLimits } from './transcript-content';

/**
 * Where the conversation of a record that grows ends, while the record does not tell so itself: as it
 * holds `size` bytes, no step after its step `step` is part of the conversation any more.
 */
export interface TranscriptEnd {
	readonly size: number;
	readonly step: number;
}

/**
 * Builds one conversation from a transcript's lines, read in file order. `finish` answers what the
 * lines read so far hold, so a reader given only the end of a file still shows that end.
 */
export interface TranscriptReader {
	read(line: JsonlLine): void;
	/**
	 * Ends the conversation where `end` says, once all the record held then is read; lines that follow
	 * go on from there. Only a reader of numbered steps does.
	 */
	endAt?(end: TranscriptEnd): void;
	/**
	 * The conversation of the lines read so far. A reader that reads on as its record grows finishes
	 * again, each time from what the lines say, as no finish changes what the next one finds.
	 */
	finish(): AgentConversation;
	/** How many records of each type the lines held and where each landed, once `finish` ran. */
	census(): readonly CensusEntry[];
}

/** What the page knows of a transcript besides its lines. */
export interface TranscriptContext {
	/** The conversation's id where its path or an index names it. */
	readonly id: string | null;
	/** Whether the lines start partway into the file. */
	readonly partial: boolean;
	/** The title an index of the Agent's gives it. */
	readonly title: string | null;
	/** The folder an index of the Agent's says it worked in. */
	readonly workspace: string | null;
}

/**
 * How much of each kind of text a model holds before the rest is read when someone asks. An answer
 * that shows while it is written stands whole in sight as the record takes it.
 */
export const TEXT_LIMITS = {
	answer: { head: 4_096, inline: 65_536 },
	diff: { head: 400, inline: 2_048 },
	input: { head: 200, inline: 1_024 },
	notice: { head: 400, inline: 2_048 },
	output: { head: 200, inline: 1_024, tail: 400 },
	prompt: { head: 2_048, inline: 16_384 },
	reply: { head: 4_096, inline: 32_768 },
	summary: { head: 400, inline: 0 },
	thinking: { head: 400, inline: 2_048 },
} as const satisfies Readonly<Record<string, TextLimits>>;

/** Text of a line at a path in it, held as `limits` say. */
export function lineText(
	line: JsonlLine,
	text: string,
	path: readonly (number | string)[],
	mode: ContentMode,
	limits: TextLimits,
): ConversationText {
	return conversationText(text, { end: line.end, mode, path, start: line.start }, limits);
}

/** A time a record names, in milliseconds since the epoch; null where it names none. */
export function recordTime(value: string | undefined | null): number | null {
	if (value === undefined || value === null) return null;
	const time = Date.parse(value);
	return Number.isNaN(time) ? null : time;
}

/** The first line of a text, for a step's one-line subject. */
export function firstLine(text: string): string {
	const newline = text.indexOf('\n');
	return (newline < 0 ? text : text.slice(0, newline)).trim();
}

/** A text's value as JSON, or null where it is none. */
export function jsonOf(text: string): unknown {
	try {
		const value: unknown = JSON.parse(text);
		return value;
	} catch {
		return null;
	}
}

/** The text between an element's tags in a text that an Agent wrapped in tags; null without them. */
export function taggedText(text: string, tag: string): string | null {
	const open = `<${tag}>`;
	const start = text.indexOf(open);
	if (start < 0) return null;
	const end = text.indexOf(`</${tag}>`, start + open.length);
	return (end < 0 ? text.slice(start + open.length) : text.slice(start + open.length, end)).trim();
}

/** A text with its lines counted as the view counts a file's: none for an empty text. */
export function lineCount(text: string): number {
	if (text === '') return 0;
	let count = 1;
	for (let index = text.indexOf('\n'); index >= 0; index = text.indexOf('\n', index + 1)) {
		count += 1;
	}
	return text.endsWith('\n') ? count - 1 : count;
}

/**
 * The script a shell runs, where the command passes one with `-c`, `-lc`, `-Command` or `/c`, and
 * otherwise the command's words.
 */
export function commandText(argv: readonly string[]): string {
	const flag = argv.at(-2)?.toLowerCase();
	const script = argv.at(-1);
	if (script !== undefined && flag !== undefined && /^(?:-l?c|-command|\/c)$/u.test(flag)) {
		return script;
	}
	return argv.map((word) => (/[\s"]/u.test(word) ? JSON.stringify(word) : word)).join(' ');
}

/** A step of which nothing is known yet but what it is; its result fills in the rest. */
export function toolStep(
	id: string,
	time: number | null,
	action: ConversationToolAction,
	toolName: string,
	subject: string | null,
): DraftToolStep {
	return {
		action,
		backgroundId: null,
		changes: [],
		command: null,
		durationMs: null,
		failure: null,
		id,
		images: [],
		input: null,
		kind: 'tool',
		matches: null,
		message: null,
		output: null,
		outputCut: null,
		plan: null,
		readRange: null,
		schedule: null,
		scope: null,
		server: null,
		sources: [],
		status: 'unknown',
		subagent: null,
		subject,
		target: null,
		time,
		toolName,
	};
}

/** A command as a step asks to run it, before its result. */
export function stepCommand(
	commandLine: string,
	workingDirectory: string | null,
	description: string | null = null,
): NonNullable<ConversationToolStep['command']> {
	const described = description?.trim() ?? '';
	return {
		commandLine,
		description: described === '' ? null : described,
		exitCode: null,
		exitNote: null,
		stdin: [],
		workingDirectory,
	};
}

/** The command of the background task a step started, as the reports about the task give it. */
export function taskCommand(
	step: ConversationToolStep | null | undefined,
): ConversationTaskReport['command'] {
	const command = step?.command ?? null;
	return command === null
		? null
		: { commandLine: command.commandLine, description: command.description };
}

/** A subagent as the step that starts it names it, before any report of how it went. */
export function startedSubagent(
	name: string | null,
	fields: Partial<ConversationSubagent> = {},
): ConversationSubagent {
	return {
		agentType: null,
		background: false,
		conversation: null,
		effort: null,
		model: null,
		name,
		result: null,
		since: null,
		spawned: null,
		state: 'running',
		task: null,
		...fields,
	};
}

/** Whether a subagent's state is still one that a later report may end. */
export function subagentOnItsWay({ state }: ConversationSubagent): boolean {
	return state === 'running' || state === 'starting';
}

/**
 * Puts a subagent to work from `time` on. It goes on after the step that started it, so its card's
 * time is how long it worked on the last task it was given.
 */
export function subagentWorks(card: DraftToolStep, time: number | null): void {
	if (card.subagent === null) return;
	card.durationMs = null;
	card.subagent = { ...card.subagent, since: time, state: 'running' };
}

/** Notes on a subagent's card that it worked until `time`, where it was still at work. */
export function subagentWorkedUntil(card: DraftToolStep, time: number | null): void {
	const { subagent } = card;
	if (subagent === null || !subagentOnItsWay(subagent)) return;
	if (subagent.since !== null && time !== null) {
		card.durationMs = Math.max(0, time - subagent.since);
	}
}

/** Puts on a subagent's card how it is said to stand at `time`. */
export function subagentStands(
	card: DraftToolStep,
	state: ConversationSubagentState,
	time: number | null,
): void {
	if (card.subagent === null) return;
	subagentWorkedUntil(card, time);
	card.subagent = { ...card.subagent, state };
}

/** A person's message as its record first says it; any files, parts or output follow. */
export function userMessageItem(
	id: string,
	time: number | null,
	text: ConversationText,
	via: ConversationUserMessage['via'],
	images: readonly ConversationImage[] = [],
): DraftUserMessage {
	return {
		files: [],
		id,
		images,
		kind: 'user-message',
		output: null,
		outputBefore: 0,
		parts: [],
		planned: false,
		running: false,
		sending: null,
		text,
		time,
		via,
	};
}

export function noticeItem(
	id: string,
	time: number | null,
	topic: ConversationNoticeTopic,
	text: ConversationText,
	fields: Partial<Pick<ConversationNotice, 'command' | 'goal' | 'task'>> = {},
): ConversationNotice {
	return {
		command: null,
		goal: null,
		id,
		kind: 'notice',
		task: null,
		text,
		time,
		topic,
		...fields,
	};
}

export function errorItem(
	id: string,
	time: number | null,
	text: ConversationText,
	cause: ConversationErrorCause,
	resetsAt: number | null = null,
): ConversationError {
	return { cause, id, kind: 'error', resetsAt, text, time };
}

/**
 * Whether a turn is only a shell or slash command the person ran, which ends with its output and
 * no word from the model.
 */
export function quietTurn(turn: DraftTurn): boolean {
	const via = turn.prompt?.via;
	return (
		(via === 'shell' || via === 'command') && turn.items.every((item) => item.kind === 'notice')
	);
}

/**
 * How a turn ended that its record goes on after without saying so: stopped by the person, or cut off
 * with the run of the Agent that left it, but for one that went on after a compaction, and one with
 * only what reached the Agent, or what it noted by itself as a recap, which has nothing of the model's.
 */
export function leftTurnEnding({
	compacted,
	items,
	left,
	prompt,
}: DraftTurn): 'completed' | 'interrupted' | 'unfinished' {
	const noted = prompt === null && items.every((item) => item.kind === 'notice');
	if (compacted || noted) return 'completed';
	return left ? 'unfinished' : 'interrupted';
}

/** Whether `turn` may be under way: neither its own records nor a later run of the Agent say it ended. */
export function mayGoOn({ ending, left }: DraftTurn): boolean {
	return ending === 'unfinished' && !left;
}

/**
 * Settles the steps of a turn whose record ends before their result: on their way while the turn is,
 * cut short where the person stopped it, and otherwise not known. A subagent that no report says
 * ended is on its way while the turn is, or while the record `tells` that it works all the same, and
 * otherwise in a state the records no longer tell.
 */
export function settleUnresolvedSteps(
	turn: DraftTurn,
	resolved: ReadonlySet<ConversationItem>,
	tells: (subagent: ConversationSubagent) => boolean = () => false,
): void {
	let status: ConversationToolStatus = 'unknown';
	if (mayGoOn(turn)) status = 'running';
	else if (turn.ending === 'interrupted') status = 'interrupted';
	// A settled step is a copy in the step's place, so a conversation that is finished again as its
	// record grows settles each step afresh.
	turn.items = turn.items.map((item) => {
		if (item.kind !== 'tool') return item;
		const { subagent } = item;
		const untold =
			subagent !== null && subagentOnItsWay(subagent) && !mayGoOn(turn) && !tells(subagent);
		const unresolved = !resolved.has(item) && item.status === 'unknown';
		if (!untold && !unresolved) return item;
		const step: DraftToolStep = { ...item };
		if (untold) step.subagent = { ...subagent, state: 'unknown' };
		if (unresolved) step.status = status;
		return step;
	});
}
