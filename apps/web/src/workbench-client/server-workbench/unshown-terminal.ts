import type { TerminalGeometry } from '@orchbee/terminal-protocol';

import { DEFAULT_TERMINAL_GEOMETRY } from './workspace-launch';

/**
 * The size of a terminal whose Agent's conversation shows in its place, until a person shows the
 * terminal: large enough that the Agent draws its questions, pages and lists whole, which the
 * conversation reads from there. A script a subagent asks to run is as high as it has lines.
 */
export const UNSHOWN_TERMINAL_GEOMETRY = { ...DEFAULT_TERMINAL_GEOMETRY, columns: 160, rows: 120 };

/** The size such a terminal grows to from `size`; null where that is large enough. */
export function roomForUnshownTerminal({
	columns,
	rows,
}: Pick<TerminalGeometry, 'columns' | 'rows'>): TerminalGeometry | null {
	const room = UNSHOWN_TERMINAL_GEOMETRY;
	if (columns >= room.columns && rows >= room.rows) return null;
	return { ...room, columns: Math.max(columns, room.columns), rows: Math.max(rows, room.rows) };
}
