import type { ReactElement } from 'react';

import { DesktopArea } from '../../../../../desktop-area/DesktopArea';
import { DesktopPanel } from '../../../../../desktop-panel/DesktopPanel';
import type { ListedWorkspace } from '../../../../../desktop-project-list/DesktopProjectList';
import { DesktopSidebar } from '../../../../../desktop-sidebar/DesktopSidebar';
import { DesktopTabStrip } from '../../../../../desktop-tab-strip/DesktopTabStrip';
import { DesktopWindow } from '../../../../../desktop-window/DesktopWindow';
import { TerminalText } from '../../../../../terminal-text/TerminalText';
import {
	CLAUDE_INPUT,
	CLAUDE_READY,
	claudeBanner,
	claudeComposer,
} from '../../../../../terminal-text/agent-rows';
import {
	BLANK,
	bold,
	dim,
	inputRow,
	row,
	textRow,
	toned,
	type TerminalRow,
} from '../../../../../terminal-text/terminal-row';
import { TuiSidebar, type TuiSidebarWorkspace } from '../../../../../tui-sidebar/TuiSidebar';
import { TuiTabStrip } from '../../../../../tui-tab-strip/TuiTabStrip';
import { TuiWindow } from '../../../../../tui-window/TuiWindow';
import styles from './SessionWindows.module.css';

// The passkey job the first demo tells, finished. Titles and terminal contents are the Agents' own
// words, English in every page language.
const TITLE = 'Add passkey login';

const WORKSPACES: readonly (TuiSidebarWorkspace & Pick<ListedWorkspace, 'color'>)[] = [
	{
		name: 'passkeys',
		color: 'violet',
		branch: 'feat/passkeys',
		selected: true,
		changes: [{ added: 318, removed: 31 }],
		agents: [
			{ title: TITLE, provider: 'Claude Code', state: 'done', current: true },
			{ title: 'Write the passkey API', provider: 'Codex', state: 'done' },
			{ title: 'Build the sign-in page', provider: 'Antigravity CLI', state: 'done' },
		],
	},
	{
		name: 'checkout',
		color: 'blue',
		branch: 'fix/totals',
		changes: [{ added: 41, removed: 9 }],
		agents: [{ title: 'Fix rounding in totals', provider: 'Grok', state: 'working' }],
	},
	{
		name: 'docs',
		color: 'purple',
		branch: 'quick-start',
		changes: [{ added: 86, removed: 120 }],
		agents: [{ title: 'Rewrite the quick start', provider: 'OpenCode', state: 'working' }],
	},
];

const ROWS: readonly TerminalRow[] = [
	...claudeBanner('~/code/shop-worktrees/feat-passkeys'),
	inputRow`${dim('❯')} Put both parts together and test.`,
	BLANK,
	textRow(dim('  Ran 1 shell command')),
	BLANK,
	row`⏺ ${bold('Passkey login works.')}`,
	textRow('  All 214 tests pass.'),
	BLANK,
	row`${toned('claude', '✻')} ${dim('Brewed for 3m 02s')}`,
];

const PINNED: readonly TerminalRow[] = claudeComposer([CLAUDE_INPUT], [CLAUDE_READY]);

/**
 * The same Agents in the desktop application and in the terminal interface, side by side, each window
 * under its name (`appName`, `terminalName`). Each lays out at its own size and runs on past its
 * panel's right and bottom edges. It is a picture labelled by `label`, as tall as whatever holds it.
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
		<div className={styles['windows']}>
			<div className={styles['panel']}>
				<p className={styles['name']}>{appName}</p>
				<div className={styles['app']}>
					<DesktopWindow
						label={label}
						size='full'
						chosen='shop'
						sidebar={<DesktopSidebar projects={[{ name: 'shop', workspaces: WORKSPACES }]} />}
					>
						<DesktopArea strip={<DesktopTabStrip tabs={[{ title: TITLE, state: 'done' }]} />}>
							<DesktopPanel title={TITLE} state='done' focus rows={ROWS} pinned={PINNED} />
						</DesktopArea>
					</DesktopWindow>
				</div>
			</div>
			<div className={styles['panel']}>
				<p className={styles['name']}>{terminalName}</p>
				<div className={styles['terminal']}>
					<TuiWindow label={label} sidebar={<TuiSidebar project='shop' workspaces={WORKSPACES} />}>
						<TuiTabStrip title={TITLE} state='done' />
						<TerminalText rows={ROWS} pinned={PINNED} agent host='terminal' />
					</TuiWindow>
				</div>
			</div>
		</div>
	);
}
