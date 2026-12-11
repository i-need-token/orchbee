import type { AgentState } from '../../../../../state-glyph/StateGlyph';
import { textRow, type TerminalRow } from '../../../../../terminal-text/terminal-row';

/** The state words `orchbee agent list` prints. */
const CLI_STATE: Readonly<Record<AgentState, string>> = {
	working: 'Working',
	attention: 'Blocked',
	done: 'Done',
	idle: 'Idle',
	failed: 'Error',
};

/** An Agent as `orchbee agent list` prints it. */
interface AgentListEntry {
	readonly handle: string;
	readonly agent: string;
	readonly state: AgentState;
	readonly cwd: string;
}

/**
 * `orchbee agent list`, default text, as terminal rows: six padded columns, two spaces apart, the
 * last cut with an ellipsis to what an 80-cell row leaves it, as the command cuts it.
 */
export function agentList(agents: readonly AgentListEntry[]): TerminalRow[] {
	const handleWidth = Math.max(...agents.map((agent) => agent.handle.length));
	const widths = [4, handleWidth, 12, 4, 9];
	// 80 cells less the fixed columns and five two-cell gaps leave 45 to HANDLE, NAME and CWD.
	const cwdWidth = 45 - handleWidth - 4;
	const cut = (text: string): string =>
		text.length <= cwdWidth ? text : `${text.slice(0, cwdWidth - 1)}…`;
	const line = (cells: readonly string[]): TerminalRow =>
		textRow(cells.map((cell, index) => cell.padEnd(widths[index] ?? 0)).join('  '));
	return [
		line(['#', 'HANDLE', 'AGENT', 'NAME', 'STATE', 'CWD']),
		...agents.map((agent, index) =>
			line([
				String(index + 1),
				agent.handle,
				agent.agent,
				'-',
				CLI_STATE[agent.state],
				cut(agent.cwd),
			]),
		),
	];
}
