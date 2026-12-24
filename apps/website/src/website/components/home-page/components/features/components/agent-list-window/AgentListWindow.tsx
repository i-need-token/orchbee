import type { ReactElement } from 'react';

import { DesktopPanel } from '../../../../../desktop-panel/DesktopPanel';
import {
	DesktopSidebar,
	type DesktopSidebarWorkspace,
} from '../../../../../desktop-sidebar/DesktopSidebar';
import { DesktopTabStrip } from '../../../../../desktop-tab-strip/DesktopTabStrip';
import { DesktopWindow } from '../../../../../desktop-window/DesktopWindow';
import { bold, cyan, green, row, textRow } from '../../../../../terminal-text/terminal-row';

// Ten Agents at a shop's code, one of them waiting for the person, who is at a terminal of their own in
// the last Workspace: no Agent's row is the current one, so the states are all the color the list has.
// Titles and terminal contents are English in every page language.
const WORKSPACES: readonly DesktopSidebarWorkspace[] = [
	{
		name: 'search',
		branch: 'faster-search',
		agents: [
			{ title: 'Index product tags', provider: 'Grok', state: 'working', unread: false },
			{ title: 'Speed up search', provider: 'Codex', state: 'attention', unread: false },
			{ title: 'Write search tests', provider: 'OpenCode', state: 'working', unread: false },
		],
	},
	{
		name: 'passkeys',
		branch: 'feat/passkeys',
		agents: [
			{ title: 'Add passkey login', provider: 'Claude Code', state: 'working', unread: false },
			{ title: 'Write the passkey API', provider: 'Codex', state: 'working', unread: false },
			{ title: 'Build the sign-in page', provider: 'OpenCode', state: 'working', unread: false },
		],
	},
	{
		name: 'checkout',
		branch: 'fix/totals',
		agents: [
			{
				title: 'Fix rounding in totals',
				provider: 'Antigravity CLI',
				state: 'done',
				unread: false,
			},
		],
	},
	{
		name: 'docs',
		branch: 'quick-start',
		agents: [
			{ title: 'Rewrite the quick start', provider: 'Claude Code', state: 'done', unread: false },
		],
	},
	{
		name: 'deps',
		branch: 'update-deps',
		agents: [{ title: 'Update dependencies', provider: 'Codex', state: 'working', unread: false }],
	},
	{
		name: 'photos',
		branch: 'smaller-photos',
		agents: [{ title: 'Compress product photos', provider: 'Pi', state: 'working', unread: false }],
	},
	{ name: 'shop', branch: 'main', selected: true, agents: [] },
];

const ROWS = [
	textRow('dev@mac shop % pnpm dev'),
	textRow(''),
	row`  ${green('VITE')}  ready in ${bold('312 ms')}`,
	textRow(''),
	row`  ${green('➜')}  ${bold('Local')}: ${cyan('http://localhost:5173/')}`,
];

/** The desktop application with ten Agents in its Sidebar, one of them waiting for the person. It is a
 * picture labelled by `label`. */
export function AgentListWindow({ label }: { label: string }): ReactElement {
	return (
		<DesktopWindow
			label={label}
			size='full'
			sidebar={<DesktopSidebar project='shop' workspaces={WORKSPACES} />}
		>
			<DesktopTabStrip title='pnpm dev' />
			<DesktopPanel title='pnpm dev' focus alone rows={ROWS} />
		</DesktopWindow>
	);
}
