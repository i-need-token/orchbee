/** The sixteen ANSI colors, which the window repaints in the selected theme's palette. */
export const DEMO_PALETTE = {
	black: 0,
	red: 1,
	green: 2,
	yellow: 3,
	blue: 4,
	magenta: 5,
	cyan: 6,
	white: 7,
	brightBlack: 8,
	brightRed: 9,
	brightGreen: 10,
	brightYellow: 11,
	brightBlue: 12,
	brightMagenta: 13,
	brightCyan: 14,
	brightWhite: 15,
} as const;

/**
 * A `0xRRGGBB` color for a light terminal and one for a dark terminal, as a CLI that asks its
 * terminal for the background picks its light or dark look.
 */
export interface DemoSchemeColor {
	readonly dark: number;
	readonly light: number;
}

/**
 * The terminal's own background moved `shade` of the way toward black where it is light and toward
 * white where it is dark, as a CLI tints a block against whatever background it finds.
 */
interface DemoShadeColor {
	readonly shade: number;
}

/**
 * A palette color by name, which follows the theme; a fixed `0xRRGGBB` color, which does not; or a
 * color that follows the terminal's background.
 */
export type DemoColor = keyof typeof DEMO_PALETTE | number | DemoSchemeColor | DemoShadeColor;

export interface DemoStyle {
	readonly background?: DemoColor | undefined;
	readonly bold?: boolean | undefined;
	readonly dim?: boolean | undefined;
	readonly foreground?: DemoColor | undefined;
	readonly inverse?: boolean | undefined;
	readonly italic?: boolean | undefined;
	readonly strikethrough?: boolean | undefined;
	readonly underline?: boolean | undefined;
}

export interface DemoSpan {
	readonly style?: DemoStyle | undefined;
	readonly text: string;
}

/** One row of styled text, as a program lays it out before the screen sizes it into cells. */
export type DemoLine = readonly DemoSpan[];

const EMPTY_LINE: DemoLine = [];

/**
 * The columns one code point takes: two for the wide East Asian ranges this demo writes, none for
 * combining marks and controls, one otherwise. Ambiguous-width symbols take one, as in Ghostty.
 */
export function demoCodePointWidth(codePoint: number): 0 | 1 | 2 {
	if (codePoint < 0x20 || (codePoint >= 0x7f && codePoint < 0xa0)) return 0;
	if (
		(codePoint >= 0x0300 && codePoint <= 0x036f) ||
		(codePoint >= 0x200b && codePoint <= 0x200f) ||
		(codePoint >= 0xfe00 && codePoint <= 0xfe0f)
	) {
		return 0;
	}
	if (
		(codePoint >= 0x1100 && codePoint <= 0x115f) ||
		(codePoint >= 0x2e80 && codePoint <= 0x303e) ||
		(codePoint >= 0x3041 && codePoint <= 0x33ff) ||
		(codePoint >= 0x3400 && codePoint <= 0x4dbf) ||
		(codePoint >= 0x4e00 && codePoint <= 0x9fff) ||
		(codePoint >= 0xa000 && codePoint <= 0xa4cf) ||
		(codePoint >= 0xac00 && codePoint <= 0xd7a3) ||
		(codePoint >= 0xf900 && codePoint <= 0xfaff) ||
		(codePoint >= 0xfe30 && codePoint <= 0xfe4f) ||
		(codePoint >= 0xff00 && codePoint <= 0xff60) ||
		(codePoint >= 0xffe0 && codePoint <= 0xffe6) ||
		(codePoint >= 0x1f300 && codePoint <= 0x1f64f) ||
		(codePoint >= 0x1f900 && codePoint <= 0x1f9ff) ||
		(codePoint >= 0x20000 && codePoint <= 0x3fffd)
	) {
		return 2;
	}
	return 1;
}

export function demoTextWidth(text: string): number {
	let width = 0;
	for (const character of text) width += demoCodePointWidth(character.codePointAt(0) ?? 0);
	return width;
}

/** Text with each tab replaced by the spaces up to the next stop, `tabWidth` columns apart. */
export function expandDemoTabs(text: string, tabWidth: number): string {
	if (!text.includes('\t')) return text;
	let column = 0;
	let expanded = '';
	for (const character of text) {
		if (character === '\t') {
			const spaces = tabWidth - (column % tabWidth);
			expanded += ' '.repeat(spaces);
			column += spaces;
		} else {
			expanded += character;
			column += demoCodePointWidth(character.codePointAt(0) ?? 0);
		}
	}
	return expanded;
}

export function demoLineWidth(line: DemoLine): number {
	let width = 0;
	for (const piece of line) width += demoTextWidth(piece.text);
	return width;
}

export function span(text: string, style?: DemoStyle): DemoSpan {
	return style === undefined ? { text } : { style, text };
}

/** Breaks a line into rows of at most `columns` cells, preferring the last space as the break. */
export function wrapDemoLine(line: DemoLine, columns: number, indent = 0): DemoLine[] {
	return breakLine(line, columns, indent, true);
}

/** Breaks a line at exactly `columns` cells, as a terminal wraps what a program prints past its edge. */
export function hardWrapDemoLine(line: DemoLine, columns: number): DemoLine[] {
	return breakLine(line, columns, 0, false);
}

/**
 * A composer's `typed` text, then `after`, a suggestion the cursor stands before, wrapped as
 * {@link wrapDemoLine} wraps a line, with the cursor in the cell after `typed`. When the typed text
 * fills its last row, or ends in a space the wrap left out at a break, the cursor starts the next
 * row, where the next word will.
 */
export function wrapDemoInput(
	typed: DemoLine,
	after: DemoLine,
	columns: number,
	indent: number,
): {
	readonly cursor: { readonly column: number; readonly row: number };
	readonly lines: DemoLine[];
} {
	if (columns <= 0) return { cursor: { column: 0, row: 0 }, lines: [] };
	const characters = lineCharacters([...typed, ...after]);
	const cursorAt = lineCharacters(typed).length;
	const rows = breakRows(characters, columns, indent, true);
	const lines = rowLines(characters, rows, indent);
	for (const [index, { end, start }] of rows.entries()) {
		const left = index === 0 ? 0 : indent;
		if (cursorAt < start) return { cursor: { column: left, row: index }, lines };
		if (cursorAt < end) {
			const column = left + charactersWidth(characters, start, cursorAt);
			return { cursor: { column, row: index }, lines };
		}
	}
	const last = rows.at(-1);
	if (last === undefined) return { cursor: { column: 0, row: 0 }, lines: [[]] };
	const column =
		(rows.length === 1 ? 0 : indent) + charactersWidth(characters, last.start, last.end);
	if (cursorAt === last.end && column < columns) {
		return { cursor: { column, row: rows.length - 1 }, lines };
	}
	return { cursor: { column: indent, row: rows.length }, lines: [...lines, []] };
}

interface DemoCharacter {
	readonly character: string;
	readonly style: DemoStyle | undefined;
}

/** A row of a broken line: its characters from `start` up to `end`. */
interface DemoRowRange {
	readonly end: number;
	readonly start: number;
}

function breakLine(line: DemoLine, columns: number, indent: number, atSpaces: boolean): DemoLine[] {
	if (columns <= 0) return [];
	if (demoLineWidth(line) <= columns) return [line];
	const characters = lineCharacters(line);
	return rowLines(characters, breakRows(characters, columns, indent, atSpaces), indent);
}

function lineCharacters(line: DemoLine): DemoCharacter[] {
	const characters: DemoCharacter[] = [];
	for (const piece of line) {
		for (const character of piece.text) characters.push({ character, style: piece.style });
	}
	return characters;
}

/** Each row's characters, the later rows indented by `indent`. */
function rowLines(
	characters: readonly DemoCharacter[],
	rows: readonly DemoRowRange[],
	indent: number,
): DemoLine[] {
	return rows.map(({ end, start }, index) => {
		const row = joinCharacters(characters.slice(start, end));
		return index === 0 || indent === 0 ? row : [span(' '.repeat(indent)), ...row];
	});
}

function charactersWidth(characters: readonly DemoCharacter[], start: number, end: number): number {
	let width = 0;
	for (const { character } of characters.slice(start, end)) {
		width += demoCodePointWidth(character.codePointAt(0) ?? 0);
	}
	return width;
}

/**
 * Where `characters` break into rows of at most `columns` cells, the later rows `indent` cells
 * narrower: with `atSpaces`, after the last space or beside the last wide character that fits,
 * leaving out the spaces at the start of the next row.
 */
function breakRows(
	characters: readonly DemoCharacter[],
	columns: number,
	indent: number,
	atSpaces: boolean,
): DemoRowRange[] {
	const rows: DemoRowRange[] = [];
	let start = 0;
	while (start < characters.length) {
		const room = rows.length === 0 ? columns : Math.max(1, columns - indent);
		let width = 0;
		let end = start;
		// Where the next row may begin: after a space, or on either side of a wide character, since
		// Chinese and Japanese text breaks between any two characters.
		let lastBreak = -1;
		while (end < characters.length) {
			const next = characters[end];
			if (next === undefined) break;
			const characterWidth = demoCodePointWidth(next.character.codePointAt(0) ?? 0);
			const breaksAround = next.character === ' ' || characterWidth > 1;
			if (width + characterWidth > room) {
				if (breaksAround) lastBreak = end;
				break;
			}
			if (breaksAround) lastBreak = end + 1;
			width += characterWidth;
			end += 1;
		}
		if (atSpaces && end < characters.length && lastBreak > start) end = lastBreak;
		if (end === start) end = start + 1;
		rows.push({ end, start });
		start = end;
		if (atSpaces) {
			while (start < characters.length && characters[start]?.character === ' ') start += 1;
		}
	}
	return rows;
}

/** Cuts a line to `columns` cells, ending with an ellipsis when it had to cut. */
export function truncateDemoLine(line: DemoLine, columns: number): DemoLine {
	if (demoLineWidth(line) <= columns) return line;
	if (columns <= 0) return EMPTY_LINE;
	const result: DemoSpan[] = [];
	let width = 0;
	const room = columns - 1;
	for (const piece of line) {
		let text = '';
		for (const character of piece.text) {
			const characterWidth = demoCodePointWidth(character.codePointAt(0) ?? 0);
			if (width + characterWidth > room) {
				if (text.length > 0) result.push(span(text, piece.style));
				result.push(span('…', piece.style));
				return result;
			}
			text += character;
			width += characterWidth;
		}
		if (text.length > 0) result.push(span(text, piece.style));
	}
	return result;
}

/** Fills a line with styled spaces up to `columns`, as a box or a highlighted row needs. */
export function padDemoLine(line: DemoLine, columns: number, style?: DemoStyle): DemoLine {
	const width = demoLineWidth(line);
	return width >= columns ? line : [...line, span(' '.repeat(columns - width), style)];
}

function joinCharacters(characters: readonly DemoCharacter[]): DemoLine {
	const row: DemoSpan[] = [];
	let text = '';
	let style: DemoStyle | undefined;
	for (const entry of characters) {
		if (entry.style !== style && text.length > 0) {
			row.push(span(text, style));
			text = '';
		}
		style = entry.style;
		text += entry.character;
	}
	if (text.length > 0) row.push(span(text, style));
	return row;
}
