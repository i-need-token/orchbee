import type { ReactElement } from 'react';

import { DesktopArea } from '../../../../../../../desktop-area/DesktopArea';
import { DesktopPanel } from '../../../../../../../desktop-panel/DesktopPanel';
import type { ListedWorkspace } from '../../../../../../../desktop-project-list/DesktopProjectList';
import type { DesktopRailProject } from '../../../../../../../desktop-rail/DesktopRail';
import { DesktopSidebar } from '../../../../../../../desktop-sidebar/DesktopSidebar';
import { DesktopTabStrip } from '../../../../../../../desktop-tab-strip/DesktopTabStrip';
import { DesktopWindow } from '../../../../../../../desktop-window/DesktopWindow';
import { codexAsks, codexBanner } from '../../../../../../../terminal-text/agent-rows';
import {
	BLANK,
	bold,
	codexBlock,
	cyan,
	dim,
	green,
	row,
	type TerminalRow,
} from '../../../../../../../terminal-text/terminal-row';

const PROJECTS: readonly DesktopRailProject[] = [
	{ name: 'shop', color: 'indigo', state: 'attention' },
	{ name: 'mobile app', color: 'teal' },
	{ name: 'docs', color: 'purple' },
];

// The ten Agents of the pile beside it, at the same jobs. Titles and terminal contents are English in
// every page language.
const WORKSPACES: readonly ListedWorkspace[] = [
	{
		name: 'passkeys',
		color: 'violet',
		branch: 'feat/passkeys',
		agents: [
			{ title: 'Add passkey login', state: 'working' },
			{ title: 'Write the passkey API', state: 'working' },
			{ title: 'Build the sign-in page', state: 'working' },
		],
	},
	{
		name: 'search',
		color: 'teal',
		branch: 'faster-search',
		selected: true,
		agents: [
			{ title: 'Index product tags', state: 'working' },
			{ title: 'Speed up search', state: 'attention', current: true },
			{ title: 'Write search tests', state: 'working' },
		],
	},
	{
		name: 'shop',
		color: 'blue',
		branch: 'main',
		agents: [
			{ title: 'Fix rounding in totals', state: 'done' },
			{ title: 'Rewrite the quick start', state: 'done' },
			{ title: 'Update dependencies', state: 'working' },
			{ title: 'Compress product photos', state: 'working' },
		],
	},
];

const ROWS: readonly TerminalRow[] = [
	...codexBanner('~/code/shop-worktrees/faster-search'),
	...codexBlock(row`${dim('›')} Speed up search.`),
	BLANK,
	row`${green('•')} ${bold('Explored')}`,
	row`${dim('  └ ')}${cyan('Read')} search.ts, index.ts`,
	BLANK,
	...codexAsks('pnpm add minisearch'),
];

/** The desktop application with ten Agents in its Sidebar, the one that asks something in yellow and
 * open beside the list. It is a picture labelled by `label`. */
export function AgentListWindow({ label }: { label: string }): ReactElement {
	return (
		<DesktopWindow
			label={label}
			size='band'
			projects={PROJECTS}
			chosen='shop'
			sidebar={<DesktopSidebar projects={[{ name: 'shop', workspaces: WORKSPACES }]} />}
		>
			<DesktopArea
				strip={<DesktopTabStrip tabs={[{ title: 'Speed up search', state: 'attention' }]} />}
			>
				<DesktopPanel title='Speed up search' state='attention' focus rows={ROWS} />
			</DesktopArea>
		</DesktopWindow>
	);
}
