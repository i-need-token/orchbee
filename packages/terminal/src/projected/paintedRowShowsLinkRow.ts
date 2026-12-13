import { TerminalRowFlag } from '@orchbee/terminal-protocol';

import type { TerminalBufferRow } from '../buffer-rows';
import { projectedCellDisplayWidth } from './packed-terminal-store';

interface PaintedRow {
	readonly rowFlags: number;
	readonly widths: Uint8Array;
	grapheme(column: number): string;
	hyperlink(column: number): string | null;
}

/**
 * Whether a painted row still shows the cells a link was detected from: the same graphemes,
 * explicit hyperlinks, cell widths, and soft-wrap joins. A row read without render cells cannot be
 * compared and never matches.
 */
export function paintedRowShowsLinkRow(
	painted: PaintedRow,
	row: TerminalBufferRow,
	columns: number,
): boolean {
	const cells = row.cells;
	if (
		cells === null ||
		cells.length !== columns ||
		((painted.rowFlags & TerminalRowFlag.wrap) !== 0) !== row.wrap ||
		((painted.rowFlags & TerminalRowFlag.wrapContinuation) !== 0) !== row.wrapContinuation
	) {
		return false;
	}
	for (const cell of cells) {
		if (
			projectedCellDisplayWidth(painted.widths[cell.column] ?? 0) !== cell.width ||
			painted.grapheme(cell.column) !== cell.grapheme ||
			painted.hyperlink(cell.column) !== cell.hyperlink
		) {
			return false;
		}
	}
	return true;
}
