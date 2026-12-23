import { DEFAULT_TERMINAL_GEOMETRY } from './workspace-launch';

/**
 * The size of a terminal whose Agent's conversation shows in its place, until a person shows the
 * terminal: large enough that the Agent draws its questions, pages and lists whole, which the
 * conversation reads from there. A script a subagent asks to run is as high as it has lines.
 */
export const UNSHOWN_TERMINAL_GEOMETRY = { ...DEFAULT_TERMINAL_GEOMETRY, columns: 160, rows: 120 };
