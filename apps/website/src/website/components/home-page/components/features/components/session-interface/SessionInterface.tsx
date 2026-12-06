import type { ReactElement } from 'react';

import { bold, dim, inputRow, row, textRow } from '../../../../../terminal-text/terminal-row';
import type { TerminalThemeData } from '../../../../../terminal-text/terminalThemeData';
import { TuiPanel } from '../../../../../tui-panel/TuiPanel';
import { TuiSidebar, type TuiSidebarWorkspace } from '../../../../../tui-sidebar/TuiSidebar';
import { TuiTabStrip } from '../../../../../tui-tab-strip/TuiTabStrip';
import { TuiWindow } from '../../../../../tui-window/TuiWindow';

// Codex at its part, waiting for the person. Terminal contents are English in every page language.
const CODEX_ROWS = [
	inputRow`${dim('›')} Port the modules in port/b.txt`,
	row`• ${bold('Ran')} ${dim('cargo test -p tolva-http2')}`,
	textRow('  1 test failed: frame::rejects_oversized'),
	textRow('• Allow running the Zig baseline again? (y/n)'),
];

/**
 * The terminal interface in its host terminal with the same Session the desktop application shows:
 * the sidebar with `workspaces`, and Codex's Tab beside it. It takes the terminal theme `theme`
 * carries, and is a picture labelled by `label`.
 */
export function SessionInterface({
	label,
	theme,
	workspaces,
}: {
	label: string;
	theme: TerminalThemeData;
	workspaces: readonly TuiSidebarWorkspace[];
}): ReactElement {
	return (
		<TuiWindow
			label={label}
			size='play'
			theme={theme}
			sidebar={<TuiSidebar project='tolva' workspaces={workspaces} />}
		>
			<TuiTabStrip title='Port part B' state='attention' unread />
			<TuiPanel title='Port part B' state='attention' focus alone rows={CODEX_ROWS} />
		</TuiWindow>
	);
}
