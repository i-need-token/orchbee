import type { ReactElement } from 'react';

import { DesktopPanel } from '../../../../../desktop-panel/DesktopPanel';
import { DesktopSidebar } from '../../../../../desktop-sidebar/DesktopSidebar';
import { DesktopTabStrip } from '../../../../../desktop-tab-strip/DesktopTabStrip';
import { DesktopWindow } from '../../../../../desktop-window/DesktopWindow';
import { agentList } from '../../../../../session-scene/session';
import { ShellWindow } from '../../../../../shell-window/ShellWindow';
import {
	bold,
	dim,
	inputRow,
	promptRow,
	row,
	textRow,
} from '../../../../../terminal-text/terminal-row';
import type { TerminalThemeData } from '../../../../../terminal-text/terminalThemeData';
import { TuiPanel } from '../../../../../tui-panel/TuiPanel';
import { TuiSidebar, type TuiSidebarWorkspace } from '../../../../../tui-sidebar/TuiSidebar';
import { TuiTabStrip } from '../../../../../tui-tab-strip/TuiTabStrip';
import { TuiWindow } from '../../../../../tui-window/TuiWindow';
import styles from './SessionWindows.module.css';

// The port the demo above tells, as the Session stands partway: the three leads at work, Codex
// waiting for the person, Antigravity CLI done. Titles and terminal contents are the Agents' own
// words, English in every page language.
const WORKSPACES: readonly TuiSidebarWorkspace[] = [
	{
		name: 'tolva',
		branch: 'main',
		agents: [
			{
				title: 'Port the runtime to Rust',
				provider: 'Claude Code',
				state: 'working',
				unread: false,
			},
		],
	},
	{
		name: 'port-rust',
		branch: 'port/rust',
		selected: true,
		ahead: 3,
		agents: [
			{ title: 'Port part A', provider: 'OpenCode', state: 'working', unread: false },
			{ title: 'Port part B', provider: 'Codex', state: 'attention', unread: true },
			{ title: 'Port part C', provider: 'Antigravity CLI', state: 'done', unread: true },
		],
	},
];

// Codex at its part, waiting for the person.
const CODEX_ROWS = [
	inputRow`${dim('›')} Port the modules in port/b.txt`,
	row`• ${bold('Ran')} ${dim('cargo test -p tolva-http2')}`,
	textRow('  1 test failed: frame::rejects_oversized'),
	textRow('• Allow running the Zig baseline again? (y/n)'),
];

// What `orchbee agent list` prints for the same Session, in a shell in the project's checkout on
// the demo's Mac. The leads work in the port's worktree.
const PORT = '/Users/demo/code/tolva-worktrees/port-rust';

const SHELL_ROWS = [
	promptRow('~/code/tolva', 'main', bold('orchbee agent list')),
	...agentList([
		{
			handle: '@panel:0x2a',
			agent: 'claude-code',
			state: 'working',
			cwd: '/Users/demo/code/tolva',
		},
		{ handle: '@panel:0x41', agent: 'opencode', state: 'working', cwd: PORT },
		{ handle: '@panel:0x4c', agent: 'codex', state: 'attention', cwd: PORT },
		{ handle: '@panel:0x57', agent: 'antigravity', state: 'done', cwd: PORT },
	]),
	promptRow('~/code/tolva', 'main'),
];

/**
 * One Session in its three clients, side by side as the demo stands its windows, each on a sand
 * panel of its own: the desktop application with its Sidebar and Codex's Panel, the terminal
 * interface with the same sidebar and Panel, and a terminal where `orchbee agent list` lists the
 * same Agents. Each window lays out at its own size, shows its frame from its top left corner, and
 * runs on past its panel's right and bottom edges. The drawn terminals take the terminal theme
 * `theme` carries. It is a picture labelled by `label`, as tall as whatever holds it.
 */
export function SessionWindows({
	label,
	theme,
}: {
	label: string;
	theme: TerminalThemeData;
}): ReactElement {
	return (
		<div className={styles['windows']} role='img' aria-label={label}>
			<div className={styles['desk']}>
				<div className={styles['fullSize']}>
					<DesktopWindow
						label={label}
						size='full'
						theme={theme}
						sidebar={<DesktopSidebar project='tolva' workspaces={WORKSPACES} />}
					>
						<DesktopTabStrip title='Port part B' state='attention' unread />
						<DesktopPanel title='Port part B' state='attention' focus alone rows={CODEX_ROWS} />
					</DesktopWindow>
				</div>
			</div>
			<div className={styles['tui']}>
				<div className={styles['playSize']}>
					<TuiWindow
						label={label}
						size='play'
						theme={theme}
						sidebar={<TuiSidebar project='tolva' workspaces={WORKSPACES} />}
					>
						<TuiTabStrip title='Port part B' state='attention' unread />
						<TuiPanel title='Port part B' state='attention' focus alone rows={CODEX_ROWS} />
					</TuiWindow>
				</div>
			</div>
			<div className={styles['shell']}>
				<div className={styles['fullSize']}>
					<ShellWindow label={label} size='full' rows={SHELL_ROWS} />
				</div>
			</div>
		</div>
	);
}
