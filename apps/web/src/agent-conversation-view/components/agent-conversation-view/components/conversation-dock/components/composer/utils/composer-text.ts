import { joinedTexts, takesShellCommand } from '../../../../../../../../agent-conversation-model';

/**
 * How a message names a file by its path for an Agent that reads any file so named: `@` and the
 * path, in double quotes where the path holds a space and no quote, as Antigravity CLI reads both.
 */
export function pathReference(path: string): string {
	return /\s/u.test(path) && !path.includes('"') ? `@"${path}"` : `@${path}`;
}

/**
 * Whether the text pasted with `files` is none, or only what names them, a name or a path to a line,
 * so that the files are what the person pastes; otherwise the text is, with a picture of it beside.
 */
export function namesOnly(text: string, files: readonly { readonly name: string }[]): boolean {
	const names = new Set(files.map(({ name }) => name));
	return text
		.split(/[\r\n]+/u)
		.map((line) => line.trim())
		.every((line) => line === '' || names.has(line.split(/[\\/]/u).at(-1) ?? ''));
}

/** `first` with `rest` after it, a blank line between, or `first` alone where `rest` is blank. */
export function joinBefore(first: string, rest: string): string {
	if (rest.trim() === '') return first;
	if (first.trim() === '') return rest;
	return `${first.trimEnd()}\n\n${rest.trimStart()}`;
}

/** What the input box holds, and where its caret stands. */
export interface BoxText {
	readonly text: string;
	readonly caret: number;
}

/**
 * The input box once `back`, a message that comes back into it, goes in before what the person typed
 * there, a blank line between, with the caret where they left it in their own text at `caret`, or
 * after the message where they typed nothing. Every message that comes back goes in so, but for a
 * command for their own shell, which goes after a message, and nothing the person typed meanwhile is
 * lost or moved from under the caret.
 */
export function putBack(back: string, typed: string, caret: number): BoxText {
	const at = Math.min(Math.max(caret, 0), typed.length);
	if (back.trim() === '') return { caret: at, text: typed };
	const text = joinedTexts(back, typed);
	if (typed.trim() === '') return { caret: text.length, text };
	const commands = [back, typed].filter(takesShellCommand).length;
	// A command goes after the message they typed, which starts the box's text then.
	if (commands === 1 && takesShellCommand(back)) return { caret: at, text };
	// Their text ends it, without what a command's next lines and any text's start go without.
	const words = (commands === 2 ? typed.slice(1) : typed).trimStart();
	return { caret: text.length - Math.min(typed.length - at, words.length), text };
}

/** What the person typed after `@` or at the start of the message after `/`, up to the caret. */
export interface SuggestionTrigger {
	readonly trigger: '/' | '@';
	readonly query: string;
	/** Where the `@` or `/` stands, which a chosen suggestion replaces up to the caret. */
	readonly start: number;
}

/** A mention starts the text or follows a space, and runs to the caret without a space. */
const MENTION = /(?:^|\s)@([^\s@]*)$/u;
/** A command is the message's start, a word after `/` without a space. */
const COMMAND = /^\/(\S*)$/u;

/** What the text holds before the caret that the Agent lists suggestions for; null for nothing. */
export function suggestionTrigger(
	text: string,
	caret: number,
	offers: { readonly mentions: boolean; readonly commands: boolean },
): SuggestionTrigger | null {
	const before = text.slice(0, caret);
	if (offers.commands) {
		const command = COMMAND.exec(before);
		if (command !== null) return { query: command[1] ?? '', start: 0, trigger: '/' };
	}
	if (offers.mentions) {
		const mention = MENTION.exec(before);
		if (mention !== null) {
			const query = mention[1] ?? '';
			return { query, start: caret - query.length - 1, trigger: '@' };
		}
	}
	return null;
}

/** Where a whole mention stands in the text. */
export interface TextRange {
	readonly start: number;
	readonly end: number;
}

/**
 * A file or folder the person chose to name in the message, which the box shows as one piece by its
 * name and the message sends as the Agent writes it.
 */
export interface ComposerMention {
	readonly kind: 'file' | 'folder';
	/** Its path, as the piece shows it on hover. */
	readonly path: string;
	/** What the message sends for it: `@` and its path. */
	readonly sent: string;
}

/** A mention where it stands in the text, with what it names. */
export interface MentionMark extends TextRange {
	readonly mention: ComposerMention;
}

/**
 * What the box shows for a mention of `path`: `@` and its name, with as many folders before it as
 * keep it apart from what the text already names otherwise, as `@cart/index.ts` beside `@index.ts`.
 */
export function mentionShown(
	path: string,
	sent: string,
	mentions: ReadonlyMap<string, ComposerMention>,
): string {
	const parts = path.replaceAll('\\', '/').replace(/\/+$/u, '').split('/');
	for (let count = 1; count < parts.length; count += 1) {
		const shown = `@${parts.slice(-count).join('/')}`;
		const named = mentions.get(shown);
		if (named === undefined || named.sent === sent) return shown;
	}
	return sent;
}

/** Where each whole mention stands in the text, in the text's order, with what it names. */
export function mentionMarks(
	text: string,
	mentions: ReadonlyMap<string, ComposerMention>,
): MentionMark[] {
	return mentionRanges(text, mentions.keys()).flatMap(({ end, start }) => {
		const mention = mentions.get(text.slice(start, end));
		return mention === undefined ? [] : [{ end, mention, start }];
	});
}

/** The text as the message sends it, each mention the box shows by its name written whole. */
export function mentionsSent(text: string, mentions: ReadonlyMap<string, ComposerMention>): string {
	let sent = '';
	let at = 0;
	for (const { end, mention, start } of mentionMarks(text, mentions)) {
		if (start < at) continue;
		sent += text.slice(at, start) + mention.sent;
		at = end;
	}
	return sent + text.slice(at);
}

/**
 * The mention among `mentions` that a deletion at `caret` would cut into: one the caret stands in or
 * just after for Backspace, in or just before for Delete. A mention is whole only where it starts the
 * text or follows a space, and ends it or comes before one.
 */
export function mentionAt(
	text: string,
	caret: number,
	mentions: Iterable<string>,
	direction: 'backward' | 'forward',
): TextRange | null {
	for (const { end, start } of mentionRanges(text, mentions)) {
		const touches =
			direction === 'backward' ? caret > start && caret <= end : caret >= start && caret < end;
		if (touches) return { end, start };
	}
	return null;
}

/** Whether `text` holds a whole mention from `start` to `end`: at its start or after a space, and at its end or before one. */
function wholeAt(text: string, start: number, end: number): boolean {
	return (
		(start === 0 || /\s/u.test(text.charAt(start - 1))) &&
		(end === text.length || /\s/u.test(text.charAt(end)))
	);
}

/** Where each whole mention among `mentions` stands in the text, in the text's order. */
function mentionRanges(text: string, mentions: Iterable<string>): TextRange[] {
	const ranges: TextRange[] = [];
	for (const mention of mentions) {
		let start = text.indexOf(mention);
		while (start !== -1) {
			const end = start + mention.length;
			if (wholeAt(text, start, end)) ranges.push({ end, start });
			start = text.indexOf(mention, start + 1);
		}
	}
	return ranges.sort((one, other) => one.start - other.start);
}

/** How many lines a text runs to, a line break it ends with starting none. */
export function lineCount(text: string): number {
	return text.replace(/\r\n?/gu, '\n').replace(/\n$/u, '').split('\n').length;
}
