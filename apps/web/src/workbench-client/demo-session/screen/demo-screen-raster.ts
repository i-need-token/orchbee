import {
	CellWidth,
	TerminalColorKind,
	UnderlineKind,
	type TerminalFrame,
} from '@orchbee/terminal-protocol';

import {
	DEMO_PALETTE,
	demoCodePointWidth,
	type DemoColor,
	type DemoLine,
	type DemoStyle,
} from './demo-line';

/** What a program shows: its rows from the top, where its cursor stands, and its title. */
export interface DemoScreenContent {
	/** Rows past the screen's last are cut; missing rows stay blank. */
	readonly lines: readonly DemoLine[];
	/** Null hides the cursor. */
	readonly cursor: { readonly column: number; readonly row: number } | null;
	readonly title: string | null;
}

export interface DemoScreenSize {
	readonly columns: number;
	readonly rows: number;
}

type DemoCellWidth = (typeof CellWidth)[keyof typeof CellWidth];

interface DemoCell {
	readonly grapheme: string;
	/** An entry of the raster's style table. */
	readonly style: number;
	readonly width: DemoCellWidth;
}

interface DemoRasterRow {
	readonly cells: readonly DemoCell[];
	/** Equal for two rows exactly when they show the same cells. */
	readonly key: string;
}

/** A program's content placed in cells at one size. */
export interface DemoRaster {
	readonly columns: number;
	readonly cursor: { readonly column: number; readonly row: number; readonly visible: boolean };
	readonly rows: readonly DemoRasterRow[];
	readonly title: string | null;
}

type TerminalStyle = TerminalFrame['styles'][number];

const BLANK = ' ';

/**
 * The styles every raster refers to by number. One table serves all terminals, so a style keeps
 * its number for as long as the page runs and a row's key compares across frames.
 */
export class DemoStyleTable {
	readonly #ids = new Map<string, number>();
	readonly #styles: TerminalStyle[] = [terminalStyle({})];

	public constructor() {
		this.#ids.set(styleKey({}), 0);
	}

	public idOf(style: DemoStyle | undefined): number {
		if (style === undefined) return 0;
		const key = styleKey(style);
		const known = this.#ids.get(key);
		if (known !== undefined) return known;
		const id = this.#styles.length;
		this.#styles.push(terminalStyle(style));
		this.#ids.set(key, id);
		return id;
	}

	public styleOf(id: number): TerminalStyle {
		const style = this.#styles[id];
		if (style === undefined) throw new RangeError(`The demo style table has no style ${id}.`);
		return style;
	}
}

/** Places content in a grid of `size`; a wide character that would split at the edge moves down. */
export function rasterizeDemoScreen(
	content: DemoScreenContent,
	size: DemoScreenSize,
	styles: DemoStyleTable,
): DemoRaster {
	const rows: DemoRasterRow[] = [];
	for (let rowIndex = 0; rowIndex < size.rows; rowIndex += 1) {
		rows.push(rasterizeLine(content.lines[rowIndex] ?? [], size.columns, styles));
	}
	const cursor = content.cursor;
	return {
		columns: size.columns,
		cursor:
			cursor === null
				? { column: 0, row: 0, visible: false }
				: {
						column: Math.max(0, Math.min(size.columns - 1, cursor.column)),
						row: Math.max(0, Math.min(size.rows - 1, cursor.row)),
						visible: cursor.row >= 0 && cursor.row < size.rows,
					},
		rows,
		title: content.title,
	};
}

function rasterizeLine(line: DemoLine, columns: number, styles: DemoStyleTable): DemoRasterRow {
	const cells: DemoCell[] = [];
	const key: string[] = [];
	for (const piece of line) {
		const style = styles.idOf(piece.style);
		for (const character of piece.text) {
			const width = demoCodePointWidth(character.codePointAt(0) ?? 0);
			if (width === 0) continue;
			if (cells.length + width > columns) break;
			if (width === 2) {
				cells.push({ grapheme: character, style, width: CellWidth.wide });
				cells.push({ grapheme: '', style, width: CellWidth.spacerTail });
			} else {
				cells.push({ grapheme: character, style, width: CellWidth.narrow });
			}
			key.push(character, String(style));
		}
	}
	// A wide character with one column left leaves that column blank in its style-free form.
	while (cells.length < columns) {
		cells.push({ grapheme: BLANK, style: 0, width: CellWidth.narrow });
	}
	return { cells, key: `${cells.length}\u0000${key.join('\u0001')}` };
}

function styleKey(style: DemoStyle): string {
	return [
		colorKey(style.foreground),
		colorKey(style.background),
		style.bold === true ? 'b' : '',
		style.dim === true ? 'd' : '',
		style.italic === true ? 'i' : '',
		style.underline === true ? 'u' : '',
		style.inverse === true ? 'v' : '',
		style.strikethrough === true ? 's' : '',
	].join('|');
}

function colorKey(color: DemoColor | undefined): string {
	return color === undefined ? '' : String(color);
}

function terminalColor(color: DemoColor | undefined): TerminalStyle['foreground'] {
	if (color === undefined) return { kind: TerminalColorKind.default };
	if (typeof color === 'number') return { kind: TerminalColorKind.rgb, rgb: color };
	return { index: DEMO_PALETTE[color], kind: TerminalColorKind.palette };
}

function terminalStyle(style: DemoStyle): TerminalStyle {
	return {
		background: terminalColor(style.background),
		blink: false,
		bold: style.bold === true,
		faint: style.dim === true,
		foreground: terminalColor(style.foreground),
		hyperlink: null,
		inverse: style.inverse === true,
		invisible: false,
		italic: style.italic === true,
		overline: false,
		strikethrough: style.strikethrough === true,
		underline: { kind: TerminalColorKind.none },
		underlineKind: style.underline === true ? UnderlineKind.single : UnderlineKind.none,
	};
}
