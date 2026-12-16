import type {
	AgentConversation,
	ConversationItem,
	ConversationText,
	ConversationToolStatus,
} from '../agent-conversation-model';
import type { CensusEntry } from '../agent-conversation-coverage';
import type { DraftToolStep, DraftTurn } from './ConversationAssembler';
import type { JsonlLine } from './jsonl-lines';
import { conversationText, type ContentMode, type TextLimits } from './transcript-content';

/**
 * Builds one conversation from a transcript's lines, read in file order. `finish` answers what the
 * lines read so far hold, so a reader given only the end of a file still shows that end.
 */
export interface TranscriptReader {
	read(line: JsonlLine): void;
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

/** How much of each kind of text a model holds before the rest is read when someone asks. */
export const TEXT_LIMITS = {
	diff: { head: 0, inline: 2_048 },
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

/**
 * Settles the steps of a turn whose record ends before their result: on their way while the turn is,
 * cut short where the person stopped it, and otherwise not known.
 */
export function settleUnresolvedSteps(
	turn: DraftTurn,
	resolved: ReadonlySet<ConversationItem>,
): void {
	let status: ConversationToolStatus = 'unknown';
	if (turn.ending === 'unfinished') status = 'running';
	else if (turn.ending === 'interrupted') status = 'interrupted';
	for (const item of turn.items) {
		if (item.kind !== 'tool' || resolved.has(item) || item.status !== 'unknown') continue;
		const step: DraftToolStep = item;
		step.status = status;
	}
}
