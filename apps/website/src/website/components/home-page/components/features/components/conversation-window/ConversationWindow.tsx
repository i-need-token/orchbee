import type { ReactElement } from 'react';

import { DesktopArea } from '../../../../../desktop-area/DesktopArea';
import {
	DesktopConversation,
	type DesktopConversationEntry,
} from '../../../../../desktop-conversation/DesktopConversation';
import { DesktopPagePanel } from '../../../../../desktop-page-panel/DesktopPagePanel';
import { DesktopPanel } from '../../../../../desktop-panel/DesktopPanel';
import type { ListedProject } from '../../../../../desktop-project-list/DesktopProjectList';
import type { DesktopRailProject } from '../../../../../desktop-rail/DesktopRail';
import { DesktopSidebar } from '../../../../../desktop-sidebar/DesktopSidebar';
import { DesktopTabStrip } from '../../../../../desktop-tab-strip/DesktopTabStrip';
import { DesktopWindow } from '../../../../../desktop-window/DesktopWindow';
import { ShopPage } from './components/shop-page/ShopPage';

// What the two say, titles and the page are English in every page language.
const TITLE = 'Pay with a saved card';

const ENTRIES: readonly DesktopConversationEntry[] = [
	{ said: 'Let returning customers pay with a card they’ve saved.' },
	{ worked: 55 },
	{
		answered: [
			'Returning customers now see their saved card first, already chosen. Paying takes one click.',
			'Card numbers never reach our servers. We keep only the last four digits.',
		],
	},
	{
		changed: [
			{ type: 'react', name: 'CheckoutForm.tsx', folder: 'checkout', added: 15, removed: 4 },
			{
				type: 'react',
				name: 'SavedCard.tsx',
				folder: 'checkout',
				created: true,
				added: 24,
				removed: 0,
			},
			{ type: 'typescript', name: 'cards.ts', folder: 'api', added: 31, removed: 6 },
		],
		more: 2,
		added: 108,
		removed: 20,
	},
	{ said: 'Nice. Put it on staging so Mara can try it.' },
	{ worked: 12 },
];

const PROJECTS: readonly (ListedProject & DesktopRailProject)[] = [
	{
		name: 'shop',
		color: 'indigo',
		state: 'attention',
		workspaces: [
			{
				name: 'saved-cards',
				color: 'indigo',
				branch: 'feat/saved-cards',
				selected: true,
				agents: [
					{
						title: TITLE,
						state: 'attention',
						current: true,
					},
					{ title: 'Review the card form', state: 'done' },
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

/**
 * The desktop application with an Agent as a conversation: what the person asked for, the Agent's
 * answer, the files it changed and the command it asks to run, and beside it the page of the person's
 * own shop that it works on. It is a picture labelled by `label`.
 */
export function ConversationWindow({ label }: { label: string }): ReactElement {
	return (
		<DesktopWindow
			label={label}
			size='wide'
			column='main'
			projects={PROJECTS}
			sidebar={<DesktopSidebar projects={PROJECTS} />}
		>
			<DesktopArea
				strip={
					<DesktopTabStrip end='area' tabs={[{ title: TITLE, state: 'attention', active: true }]} />
				}
			>
				<DesktopPanel title={TITLE} state='attention' focus view='conversation'>
					<DesktopConversation entries={ENTRIES} asks='pnpm deploy --env staging' />
				</DesktopPanel>
			</DesktopArea>
			<DesktopArea
				strip={
					<DesktopTabStrip
						end='last-area'
						tabs={[{ title: 'Halden', icon: 'globe', active: true }]}
					/>
				}
			>
				<DesktopPagePanel address='localhost:5173/checkout' alone>
					<ShopPage />
				</DesktopPagePanel>
			</DesktopArea>
		</DesktopWindow>
	);
}
