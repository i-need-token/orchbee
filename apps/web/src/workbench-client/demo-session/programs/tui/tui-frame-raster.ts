import { CellWidth, TerminalCellWidthCode } from '@orchbee/terminal-protocol';
import type { TuiFrame, TuiInteraction } from '@orchbee/web-tui';

import type {
	DemoCell,
	DemoInteraction,
	DemoRaster,
	DemoRasterRow,
	DemoScreenSize,
	DemoStyleTable,
} from '../../screen';

/** The numbers a frame gives each style: its foreground, background, underline color, flags, and underline kind. */
const STYLE_CODES = 5;
const BLANK: DemoCell = { grapheme: ' ', style: 0, width: CellWidth.narrow };
const WIDTHS: Readonly<Record<number, DemoCell['width']>> = {
	[TerminalCellWidthCode.narrow]: CellWidth.narrow,
	[TerminalCellWidthCode.spacerHead]: CellWidth.spacerHead,
	[TerminalCellWidthCode.spacerTail]: CellWidth.spacerTail,
	[TerminalCellWidthCode.wide]: CellWidth.wide,
};

/** The modes the interface asks of its terminal, in the frame protocol's terms. */
export function tuiInteraction(interaction: TuiInteraction): DemoInteraction {
	const { bracketedPaste, focusReporting, mouseFormat, mouseTracking } = interaction;
	return {
		alternateScroll: false,
		applicationCursorKeys: false,
		applicationKeypad: false,
		bracketedPaste,
		focusReporting,
		kittyDisambiguateEscapeCodes: false,
		kittyReportAllKeysAsEscapeCodes: false,
		kittyReportAlternateKeys: false,
		kittyReportAssociatedText: false,
		kittyReportEventTypes: false,
		modifyOtherKeys2: false,
		mouseAny: mouseTracking === 'any',
		mouseButton: mouseTracking === 'button',
		mouseNormal: mouseTracking === 'normal',
		mouseSgr: mouseFormat === 'sgr',
		mouseSgrPixels: mouseFormat === 'sgr-pixels',
		mouseUtf8: mouseFormat === 'utf8',
		mouseUrxvt: mouseFormat === 'urxvt',
		mouseX10: mouseTracking === 'x10',
	};
}

/**
 * The interface's screen as `frame` draws it, placed in cells at `size`: what lies past the frame's
 * edge stays blank, and a wide character the edge would split leaves its cell blank.
 */
export function rasterizeTuiFrame(
	frame: TuiFrame,
	size: DemoScreenSize,
	styles: DemoStyleTable,
	extras: { readonly interaction: DemoInteraction; readonly title: string | null },
): DemoRaster {
	const { columns, cursorColumn, cursorRow, rows } = frame;
	const graphemes = frame.graphemes;
	const widths = frame.widths;
	const styleIndices = frame.styleIndices;
	const codes = frame.styles;
	const ids: number[] = [];
	const idOf = (index: number): number => {
		const known = ids[index];
		if (known !== undefined) return known;
		const at = index * STYLE_CODES;
		const id = styles.idOfCodes({
			background: codes[at + 1] ?? 0,
			flags: codes[at + 3] ?? 0,
			foreground: codes[at] ?? 0,
			underlineColor: codes[at + 2] ?? 0,
			underlineKind: codes[at + 4] ?? 0,
		});
		ids[index] = id;
		return id;
	};
	const rasterRows: DemoRasterRow[] = [];
	for (let row = 0; row < size.rows; row += 1) {
		const cells: DemoCell[] = [];
		const key: string[] = [];
		for (let column = 0; column < size.columns; column += 1) {
			let cell = BLANK;
			if (row < rows && column < columns) {
				const index = row * columns + column;
				const width = WIDTHS[widths[index] ?? 0] ?? CellWidth.narrow;
				// A wide character needs its tail inside the screen, and a tail its character.
				const split =
					(width === CellWidth.wide && column + 1 >= Math.min(columns, size.columns)) ||
					(width === CellWidth.spacerTail && cells.at(-1)?.width !== CellWidth.wide);
				if (!split) {
					cell = {
						grapheme: width === CellWidth.spacerTail ? '' : (graphemes[index] ?? ' '),
						style: idOf(styleIndices[index] ?? 0),
						width,
					};
				}
			}
			cells.push(cell);
			key.push(cell.grapheme, String(cell.style), cell.width);
		}
		rasterRows.push({ cells, key: `${cells.length}\u0000${key.join('\u0001')}` });
	}
	const visible =
		cursorColumn !== undefined &&
		cursorRow !== undefined &&
		cursorColumn < size.columns &&
		cursorRow < size.rows;
	return {
		columns: size.columns,
		cursor: visible
			? { column: cursorColumn, row: cursorRow, visible: true }
			: { column: 0, row: 0, visible: false },
		interaction: extras.interaction,
		rows: rasterRows,
		title: extras.title,
	};
}
