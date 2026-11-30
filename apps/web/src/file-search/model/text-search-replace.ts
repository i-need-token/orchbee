import type { FileTextSpan } from '../../file-session';
import { escapeRegExp } from './escapeRegExp';

/** What the Search view's replace box holds beside the search. */
export interface TextSearchReplaceInput {
	/** The replace box's text. */
	readonly pattern: string;
	/** Preserve Case: each replacement takes the case of the text it replaces. */
	readonly preserveCase: boolean;
}

/** How the search that found the matches read its pattern. */
export interface TextSearchReplaceQuery {
	readonly caseSensitive: boolean;
	/** Whether the pattern spans lines, which reads `^` and `$` at every line. */
	readonly multiline: boolean;
	readonly pattern: string;
	readonly regex: boolean;
	readonly wholeWord: boolean;
}

/** One match's replacement: where it lies in the text and what takes its place. */
export interface TextSearchEdit {
	readonly span: FileTextSpan;
	readonly text: string;
}

const LINE_FEED = '\n';
/** A line break of any kind, as a text model reads one. */
const LINE_BREAK = /\r\n|\r|\n/gu;
/** VS Code's case operations before a group, each changing the group's next character or the rest. */
const CASED_GROUP = /((?:\\[LUlu])*)\$(\d+)/gu;
const DIGIT = /\d/u;
const WORD_CHARACTER = /\w/u;

/**
 * The replace box read as VS Code's `ReplacePattern` reads it for a regular expression: `\\`, `\n`
 * and `\t` stand for a backslash, a line feed and a tab, `$0` for the whole match, and `$1` to `$99`,
 * `` $` `` and `$'` name parts of the match, which then make each replacement its own.
 */
function parseReplaceText(text: string): { readonly parameters: boolean; readonly text: string } {
	let parameters = false;
	let parsed = '';
	let index = 0;
	while (index < text.length) {
		const character = text.charAt(index);
		const next = text.charAt(index + 1);
		if (character === '\\' && next !== '') {
			if (next === '\\') parsed += '\\';
			else if (next === 'n') parsed += LINE_FEED;
			else if (next === 't') parsed += '\t';
			else parsed += character + next;
			index += 2;
			continue;
		}
		if (character === '$' && next !== '') {
			if (next === '0') {
				parsed += '$&';
				parameters = true;
				index += 2;
				continue;
			}
			if (next >= '1' && next <= '9') {
				// A third digit makes it no group, as in VS Code.
				let digits = 1;
				while (digits < 3 && DIGIT.test(text.charAt(index + 1 + digits))) digits += 1;
				if (digits < 3) parameters = true;
				parsed += text.slice(index, index + 1 + digits);
				index += 1 + digits;
				continue;
			}
			// The character after any other `$` is taken with it, so `$$1` names no group.
			if (next === '`' || next === "'") parameters = true;
			parsed += character + next;
			index += 2;
			continue;
		}
		parsed += character;
		index += 1;
	}
	return { parameters, text: parsed };
}

/**
 * VS Code's regular expression of a search, which the replacement reads a match with: the pattern,
 * escaped unless it is a regular expression, inside word boundaries for a whole word where its ends
 * are word characters, the first match only.
 */
function searchExpression(query: TextSearchReplaceQuery): RegExp {
	let source = query.regex ? query.pattern : escapeRegExp(query.pattern);
	if (query.wholeWord) {
		if (WORD_CHARACTER.test(source.charAt(0))) source = `\\b${source}`;
		if (WORD_CHARACTER.test(source.charAt(source.length - 1))) source = `${source}\\b`;
	}
	const flags = `${query.caseSensitive ? '' : 'i'}${query.multiline ? 'm' : ''}u`;
	return new RegExp(source, flags);
}

/** Whether both split into as many parts at `separator`, which preserves case part by part. */
function splitsAlike(matched: string, pattern: string, separator: string): boolean {
	return (
		matched.includes(separator) &&
		pattern.includes(separator) &&
		matched.split(separator).length === pattern.split(separator).length
	);
}

/**
 * VS Code's Preserve Case: the replacement in capitals for a match in capitals, in small letters for
 * one in small letters, with its first letter in the case of the match's first otherwise, part by
 * part where both have as many parts between hyphens, or between underscores, and not both.
 */
function preserveTextCase(matched: string, pattern: string): string {
	if (matched === '') return pattern;
	const hyphens = splitsAlike(matched, pattern, '-');
	const underscores = splitsAlike(matched, pattern, '_');
	if (hyphens !== underscores) {
		const separator = hyphens ? '-' : '_';
		const parts = matched.split(separator);
		return pattern
			.split(separator)
			.map((part, index) => preserveTextCase(parts[index] ?? '', part))
			.join(separator);
	}
	if (matched.toUpperCase() === matched) return pattern.toUpperCase();
	if (matched.toLowerCase() === matched) return pattern.toLowerCase();
	const first = matched.charAt(0);
	if (pattern === '') return pattern;
	if (first.toLowerCase() !== first) return pattern.charAt(0).toUpperCase() + pattern.slice(1);
	if (first.toUpperCase() !== first) return pattern.charAt(0).toLowerCase() + pattern.slice(1);
	return pattern;
}

/**
 * VS Code's case operations: `\u` and `\l` change one character of the group that follows them,
 * `\U` and `\L` the rest of it, in turn from its first character; the groups are the first match's.
 * A group without operations, or empty, stays for the replacement to fill.
 */
function applyCaseOperations(pattern: string, match: RegExpExecArray): string {
	return pattern.replaceAll(CASED_GROUP, (whole: string, operations: string, group: string) => {
		const value = match[Number(group)];
		if (operations === '' || value === undefined || value === '') return whole;
		let cased = '';
		let at = 0;
		for (const operation of operations.replaceAll('\\', '')) {
			if (at >= value.length) break;
			if (operation === 'U' || operation === 'L') {
				const rest = value.slice(at);
				cased += operation === 'U' ? rest.toUpperCase() : rest.toLowerCase();
				at = value.length;
				break;
			}
			const unit = value.charAt(at);
			cased += operation === 'u' ? unit.toUpperCase() : unit.toLowerCase();
			at += 1;
		}
		return cased + value.slice(at);
	});
}

/**
 * The replace box read for one search, as VS Code's `ReplacePattern` reads it. Without a regular
 * expression the box's text replaces each match as it is; with one, its escapes are read, and a
 * replacement that names parts of the match is worked out from each match's text, as JavaScript's
 * `replace` does, with VS Code's case operations first.
 */
export class TextSearchReplacement {
	readonly #expression: RegExp;
	readonly #parameters: boolean;
	readonly #preserveCase: boolean;
	/** The box's text with its escapes read: what replaces a match where nothing else applies. */
	readonly text: string;

	constructor(query: TextSearchReplaceQuery, input: TextSearchReplaceInput) {
		const parsed = query.regex
			? parseReplaceText(input.pattern)
			: { parameters: false, text: input.pattern };
		this.#expression = searchExpression(query);
		this.#parameters = parsed.parameters;
		this.#preserveCase = input.preserveCase;
		this.text = parsed.text;
	}

	/**
	 * What replaces `matched`, whose lines are `context`, by VS Code's fallbacks: worked out from the
	 * match's text, then from it without carriage returns, then from its lines, which a lookaround
	 * may need, then from them without carriage returns, and else the box's text as it is.
	 */
	textFor(matched: string, context: string): string {
		if (!this.#parameters && !this.#preserveCase) return this.text;
		for (const text of [matched, withoutCarriageReturns(matched)]) {
			const replaced = this.#replaceIn(text);
			if (replaced !== null) return replaced;
		}
		for (const text of [context, withoutCarriageReturns(context)]) {
			const replaced = this.#replaceIn(text);
			if (replaced !== null) return replaced;
		}
		return this.text;
	}

	/** VS Code's `getReplaceString`: the replacement of the first match in `text`; null for none. */
	#replaceIn(text: string): string | null {
		const match = this.#expression.exec(text);
		if (match === null) return null;
		const pattern = this.#preserveCase ? preserveTextCase(match[0], this.text) : this.text;
		if (!this.#parameters) return pattern;
		const replaced = text.replace(this.#expression, applyCaseOperations(pattern, match));
		if (match[0] === text) return replaced;
		return replaced.slice(
			match.index,
			match.index + match[0].length + replaced.length - text.length,
		);
	}
}

function withoutCarriageReturns(text: string): string {
	return text.replaceAll('\r\n', LINE_FEED);
}

/**
 * Where each line of `text` starts, a line per line feed as the search counts them, so a line of a
 * file with CRLF line endings ends with its carriage return.
 */
export function textLineStarts(text: string): readonly number[] {
	const starts = [0];
	for (let at = text.indexOf(LINE_FEED); at !== -1; at = text.indexOf(LINE_FEED, at + 1)) {
		starts.push(at + 1);
	}
	return starts;
}

/** Where `[line, column]` lies in the text whose lines start at `starts`; null past its end. */
function offsetOf(
	text: string,
	starts: readonly number[],
	line: number,
	column: number,
): number | null {
	const start = starts[line];
	if (start === undefined) return null;
	const end = starts[line + 1] ?? text.length + 1;
	return column < end - start ? start + column : null;
}

/** A span of the text as offsets, start to end; null where it lies past the text's end. */
export function textSpanOffsets(
	text: string,
	starts: readonly number[],
	span: FileTextSpan,
): readonly [start: number, end: number] | null {
	const start = offsetOf(text, starts, span[0], span[1]);
	const end = offsetOf(text, starts, span[2], span[3]);
	return start === null || end === null || end < start ? null : [start, end];
}

/** Where the character at `offset` lies by the lines that start at `starts`: its line and column. */
export function textOffsetPosition(
	starts: readonly number[],
	offset: number,
): readonly [line: number, column: number] {
	let low = 0;
	let high = starts.length - 1;
	while (low < high) {
		const middle = Math.ceil((low + high) / 2);
		if ((starts[middle] ?? 0) <= offset) low = middle;
		else high = middle - 1;
	}
	return [low, offset - (starts[low] ?? 0)];
}

/**
 * The line breaks of a replacement as a file with `lineEnding` has them, as VS Code's text model
 * takes inserted text with its own line ending.
 */
export function withLineEnding(text: string, lineEnding: 'crlf' | 'lf' | 'none'): string {
	return text.replaceAll(LINE_BREAK, lineEnding === 'crlf' ? '\r\n' : LINE_FEED);
}

/** `text` with each edit's span replaced by its text; the spans are in order and apart. */
export function applyTextEdits(
	text: string,
	starts: readonly number[],
	edits: readonly TextSearchEdit[],
): string | null {
	let result = '';
	let last = 0;
	for (const edit of edits) {
		const offsets = textSpanOffsets(text, starts, edit.span);
		if (offsets === null || offsets[0] < last) return null;
		result += text.slice(last, offsets[0]) + edit.text;
		last = offsets[1];
	}
	return result + text.slice(last);
}
