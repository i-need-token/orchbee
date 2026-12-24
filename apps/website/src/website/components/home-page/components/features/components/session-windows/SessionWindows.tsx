import type { ReactElement } from 'react';

import { DesktopPanel } from '../../../../../desktop-panel/DesktopPanel';
import { DesktopSidebar } from '../../../../../desktop-sidebar/DesktopSidebar';
import { DesktopTabStrip } from '../../../../../desktop-tab-strip/DesktopTabStrip';
import { DesktopWindow } from '../../../../../desktop-window/DesktopWindow';
import { TerminalText } from '../../../../../terminal-text/TerminalText';
import { bold, dim, inputRow, row, textRow } from '../../../../../terminal-text/terminal-row';
import { TuiSidebar, type TuiSidebarWorkspace } from '../../../../../tui-sidebar/TuiSidebar';
import { TuiTabStrip } from '../../../../../tui-tab-strip/TuiTabStrip';
import { TuiWindow } from '../../../../../tui-window/TuiWindow';
import styles from './SessionWindows.module.css';

// The passkey job the demo tells, all done. Titles and terminal contents are the Agents' own words,
// English in every page language.
const WORKSPACES: readonly TuiSidebarWorkspace[] = [
	{
		name: 'passkeys',
		branch: 'feat/passkeys',
		selected: true,
		agents: [
			{
				title: 'Add passkey login',
				provider: 'Claude Code',
				state: 'done',
				unread: false,
				current: true,
			},
			{ title: 'Write the passkey API', provider: 'Codex', state: 'done', unread: false },
			{ title: 'Build the sign-in page', provider: 'OpenCode', state: 'done', unread: false },
		],
	},
	{
		name: 'checkout',
		branch: 'fix/totals',
		agents: [
			{
				title: 'Fix rounding in totals',
				provider: 'Antigravity CLI',
				state: 'working',
				unread: false,
			},
		],
	},
	{
		name: 'docs',
		branch: 'quick-start',
		agents: [
			{ title: 'Rewrite the quick start', provider: 'Grok', state: 'working', unread: false },
		],
	},
];

const ROWS = [
	inputRow`${dim('❯')} Add passkey login`,
	textRow(''),
	row`⏺ ${bold('Passkey login works.')} All 214 tests pass.`,
	textRow('  Pull request #482 is ready for you.'),
];

/**
 * The same Agents in the desktop application and in the terminal interface, side by side, each window
 * under its name (`appName`, `terminalName`). Each lays out at its own size and runs on past its
 * panel's right and bottom edges. It is a picture labelled by `label`, as tall as
 * whatever holds it.
 */
export function SessionWindows({
	label,
	appName,
	terminalName,
}: {
	label: string;
	appName: string;
	terminalName: string;
}): ReactElement {
	return (
		<div className={styles['windows']} role='img' aria-label={label}>
			<div className={styles['panel']}>
				<p className={styles['name']}>{appName}</p>
				<div className={styles['app']}>
					<DesktopWindow
						label={label}
						size='full'
						sidebar={<DesktopSidebar project='shop' workspaces={WORKSPACES} />}
					>
						<DesktopTabStrip title='Add passkey login' state='done' />
						<DesktopPanel title='Add passkey login' state='done' focus alone rows={ROWS} />
					</DesktopWindow>
				</div>
			</div>
			<div className={styles['panel']}>
				<p className={styles['name']}>{terminalName}</p>
				<div className={styles['terminal']}>
					<TuiWindow label={label} sidebar={<TuiSidebar project='shop' workspaces={WORKSPACES} />}>
						<TuiTabStrip title='Add passkey login' state='done' />
						<TerminalText rows={ROWS} host='terminal' />
					</TuiWindow>
				</div>
			</div>
		</div>
	);
}
