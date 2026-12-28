import type { ReactElement } from 'react';

import { DesktopArea } from '../../../../../../../desktop-area/DesktopArea';
import {
	DesktopConversation,
	type DesktopConversationEntry,
} from '../../../../../../../desktop-conversation/DesktopConversation';
import {
	DesktopFileBar,
	type DesktopChange,
} from '../../../../../../../desktop-file-bar/DesktopFileBar';
import { DesktopPanel } from '../../../../../../../desktop-panel/DesktopPanel';
import type { ListedProject } from '../../../../../../../desktop-project-list/DesktopProjectList';
import type { DesktopRailProject } from '../../../../../../../desktop-rail/DesktopRail';
import { DesktopSidebar } from '../../../../../../../desktop-sidebar/DesktopSidebar';
import { DesktopTabStrip } from '../../../../../../../desktop-tab-strip/DesktopTabStrip';
import {
	DesktopWindow,
	type DesktopWindowTheme,
} from '../../../../../../../desktop-window/DesktopWindow';

// What the two say and the titles are English in every page language.
const TITLE = 'Add a dark mode';

const PROJECTS: readonly (ListedProject & DesktopRailProject)[] = [
	{
		name: 'shop',
		color: 'indigo',
		state: 'attention',
		workspaces: [
			{
				name: 'dark-mode',
				color: 'indigo',
				branch: 'feat/dark-mode',
				selected: true,
				agents: [
					{ title: TITLE, state: 'attention', current: true },
					{ title: 'Check the contrast', state: 'done' },
				],
			},
			{
				name: 'search',
				color: 'teal',
				branch: 'faster-search',
				agents: [{ title: 'Speed up search', state: 'working' }],
			},
		],
	},
	{
		name: 'mobile app',
		color: 'teal',
		workspaces: [
			{
				name: 'offline',
				color: 'blue',
				branch: 'feat/offline',
				agents: [{ title: 'Sync notes offline', state: 'working' }],
			},
		],
	},
	{
		name: 'docs',
		color: 'purple',
		workspaces: [
			{
				name: 'quick-start',
				color: 'purple',
				branch: 'shorter-start',
				agents: [{ title: 'Rewrite the quick start', state: 'done' }],
			},
		],
	},
];

const ENTRIES: readonly DesktopConversationEntry[] = [
	{ said: 'Give the shop a dark mode that follows the system.' },
	{ worked: 72 },
	{
		answered: [
			'The shop now turns dark when the computer does. Every color is a variable, so new pages follow by themselves.',
			[
				'See it at ',
				{ link: 'http://localhost:5173' },
				'. Product photos keep their own background, so they look the same in both.',
			],
		],
	},
	{
		changed: [
			{ type: 'typescript', name: 'colors.ts', folder: 'styles', added: 42, removed: 18 },
			{ type: 'react', name: 'Layout.tsx', folder: 'app', added: 9, removed: 3 },
			{ type: 'react', name: 'ThemeMenu.tsx', folder: 'app', created: true, added: 31, removed: 0 },
		],
		added: 82,
		removed: 21,
	},
	{ said: 'Nice. Run the tests too.' },
];

const CHANGES: readonly DesktopChange[] = [
	{ name: 'Layout.tsx', type: 'react', folder: 'app', status: 'modified' },
	{ name: 'ThemeMenu.tsx', type: 'react', folder: 'app', status: 'untracked' },
	{ name: 'colors.ts', type: 'typescript', folder: 'styles', status: 'modified' },
];

/** The desktop application in one color theme (`theme`), with a conversation and its changed files, whose
 * link and buttons wear the theme color. It is a picture labelled by `label`. */
export function ThemedWindow({
	label,
	theme,
}: {
	label: string;
	theme: DesktopWindowTheme;
}): ReactElement {
	return (
		<DesktopWindow
			label={label}
			size='wide'
			theme={theme}
			column='main'
			projects={PROJECTS}
			sidebar={<DesktopSidebar projects={PROJECTS} />}
			fileBar={<DesktopFileBar repository='shop' message='Add a dark mode' changes={CHANGES} />}
		>
			<DesktopArea
				strip={
					<DesktopTabStrip
						end='file-bar'
						tabs={[{ title: TITLE, state: 'attention', active: true }, { title: 'pnpm dev' }]}
					/>
				}
			>
				<DesktopPanel title={TITLE} state='attention' focus view='conversation'>
					<DesktopConversation entries={ENTRIES} asks='pnpm test --filter shop' />
				</DesktopPanel>
			</DesktopArea>
		</DesktopWindow>
	);
}
