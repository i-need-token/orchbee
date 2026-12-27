import type { ReactElement } from 'react';

import { ProductIcon } from '../../../../../product-icon/ProductIcon';
import { DesktopArea } from '../../../../../desktop-area/DesktopArea';
import { DesktopMenu } from '../../../../../desktop-menu/DesktopMenu';
import { DesktopPagePanel } from '../../../../../desktop-page-panel/DesktopPagePanel';
import { DesktopPanel } from '../../../../../desktop-panel/DesktopPanel';
import type { ListedProject } from '../../../../../desktop-project-list/DesktopProjectList';
import { DesktopSidebar } from '../../../../../desktop-sidebar/DesktopSidebar';
import { DesktopSplit } from '../../../../../desktop-split/DesktopSplit';
import { DesktopTabStrip } from '../../../../../desktop-tab-strip/DesktopTabStrip';
import { DesktopWindow } from '../../../../../desktop-window/DesktopWindow';
import { Figure } from '../../../../../figure/Figure';
import { tellStory } from '../../../../../figure/tellStory';
import { Pointer } from '../../../../../pointer/Pointer';
import { StateGlyph } from '../../../../../state-glyph/StateGlyph';
import {
	CLAUDE_INPUT,
	CLAUDE_READY,
	CLAUDE_WORKING,
	claudeBanner,
	claudeComposer,
} from '../../../../../terminal-text/agent-rows';
import {
	BLANK,
	bold,
	clock,
	CURSOR,
	dim,
	during,
	inputRow,
	row,
	spinner,
	textRow,
	toned,
	typed,
	type TerminalRow,
} from '../../../../../terminal-text/terminal-row';
import { OrdersPage } from './components/orders-page/OrdersPage';

// Claude Code opens the page it works on; the person points at a part of it and says what to change.
// Titles, the page and the terminal's contents are English in every page language.
const FOLDER = '~/code/shop-worktrees/new-orders-page';
const TITLE = 'New orders page';
const REFERENCE = '[content:0x6 · localhost:5173/orders · e12] region “Revenue” (main > section)';
const WISH = ' one bar per day';

/** The story of the third demo. */
const STORY = tellStory(
	{
		opened: 700,
		told: 400,
		appears: 200,
		toPick: 400,
		pick: 750,
		toChart: 200,
		over: 420,
		chosen: 550,
		menu: 80,
		toAgent: 350,
		onAgent: 450,
		sent: 350,
		typing: 500,
		typed: 700,
		enter: 350,
		edit: 500,
		built: 1100,
		done: 500,
	},
	{ still: 'onAgent', rest: 2600 },
);
const { at, cue, clock: counting, track, typing } = STORY;

const ROWS: readonly TerminalRow[] = [
	...claudeBanner(FOLDER),
	inputRow`${dim('❯')} Rebuild the orders page on the new design.`,
	BLANK,
	...during(cue('start', 'opened'), [
		row`${dim('⏺')} Edited ${bold('4')} files +318 -204, running ${bold('1')} shell command…`,
		textRow(dim('  ⎿  $ orchbee browser open 5173/orders')),
		BLANK,
		row`${spinner('claude')} ${toned('claude', 'Churning…')} ${dim('(2m 04s · thinking)')}`,
	]),
	...during(cue('opened'), [
		textRow(dim('  Edited 4 files +318 -204, ran 1 shell command')),
		BLANK,
		textRow('⏺ The new orders page is open beside you.'),
		BLANK,
		row`${toned('claude', '✻')} ${dim('Churned for 2m 05s · done 10:12 AM')}`,
		BLANK,
	]),
	...during(cue('enter'), [inputRow`${dim('❯')} ${REFERENCE}${WISH}`, BLANK]),
	...during(cue(['enter', 250], 'done'), [
		row`${dim('⏺')} Editing ${bold('1')} file +18 -24…`,
		BLANK,
	]),
	...during(cue('enter', 'done'), [
		row`${spinner('claude')} ${toned('claude', 'Noodling…')} ${dim('(')}${clock(counting('enter', 'done', 14))}${dim(' · thinking)')}`,
	]),
	...during(cue('done'), [
		textRow(dim('  Edited 1 file +18 -24')),
		BLANK,
		textRow('⏺ Revenue has one bar per day now.'),
		BLANK,
		row`${toned('claude', '✻')} ${dim('Baked for 14s · done 10:13 AM')}`,
	]),
];

const COMPOSER: readonly TerminalRow[] = claudeComposer(
	[
		...during(cue('start', 'sent'), [CLAUDE_INPUT]),
		...during(cue('sent', 'enter'), [
			row`❯ ${REFERENCE}${typed(WISH, typing('typing', 'typed'))}${CURSOR}`,
		]),
		...during(cue('enter'), [CLAUDE_INPUT]),
	],
	[
		...during(cue('start', 'opened'), [CLAUDE_WORKING]),
		...during(cue('opened', 'enter'), [CLAUDE_READY]),
		...during(cue('enter', 'done'), [CLAUDE_WORKING]),
		...during(cue('done'), [CLAUDE_READY]),
	],
);

const STATE = track('working', ['opened', 'done'], ['enter', 'working'], ['done', 'done']);

const PROJECTS: readonly ListedProject[] = [
	{
		name: 'shop',
		workspaces: [
			{
				name: 'orders',
				color: 'indigo',
				branch: 'new-orders-page',
				selected: true,
				agents: [{ title: TITLE, state: STATE, current: true }],
			},
			{
				name: 'passkeys',
				color: 'violet',
				branch: 'feat/passkeys',
				agents: [
					{ title: 'Add passkey login', state: 'working' },
					{ title: 'Write the passkey API', state: 'working' },
				],
			},
			{
				name: 'search',
				color: 'teal',
				branch: 'faster-search',
				agents: [{ title: 'Speed up search', state: 'done' }],
			},
		],
	},
];

/**
 * The third demo: the desktop application with a page of the person's own app beside the Agent that
 * builds it. The person picks a part of the page, sends it to the Agent and says what they want, and
 * the page changes. It is a picture labelled by `label`.
 */
export function PageWindow({ label, hidden }: { label: string; hidden: boolean }): ReactElement {
	return (
		<Figure story={STORY} hidden={hidden}>
			<DesktopWindow
				label={label}
				size='wide'
				column={track('main', ['opened', 'half'], [['sent', 200], 'main'], ['edit', 'half'])}
				chosen='shop'
				sidebar={<DesktopSidebar projects={PROJECTS} />}
				pointer={
					<Pointer
						places={track(
							'away',
							['appears', 'rest'],
							['toPick', 'pick'],
							['toChart', 'chart'],
							['toAgent', 'agent'],
							['typing', 'away'],
						)}
						presses={[at('pick'), at('chosen'), at('sent')]}
					/>
				}
			>
				<DesktopArea
					strip={
						<DesktopTabStrip
							tabs={[{ title: TITLE, state: STATE, active: true }, { title: 'pnpm dev' }]}
						/>
					}
				>
					<DesktopSplit>
						<DesktopPanel
							title={TITLE}
							state={STATE}
							focus={track('on', ['pick', 'off'], ['sent', 'on'])}
							rows={ROWS}
							pinned={COMPOSER}
						/>
						<DesktopPagePanel
							address='localhost:5173/orders'
							picking={track('off', ['pick', 'on'], ['chosen', 'off'])}
							pickPlace='pick'
							cue={cue('opened')}
							menu={
								<DesktopMenu
									cue={cue('menu', 'sent')}
									items={[
										{
											heading: 'Send to',
											mark: <StateGlyph state='done' host='desktop' />,
											label: `${TITLE} · Claude Code`,
											active: track('off', ['onAgent', 'on']),
											place: 'agent',
										},
										{
											mark: <ProductIcon name='copy' />,
											label: 'Copy Reference Only',
											parted: true,
										},
									]}
								/>
							}
						>
							<OrdersPage
								bars={cue('built')}
								line={cue('start', 'built')}
								picked={cue('over', 'sent')}
							/>
						</DesktopPagePanel>
					</DesktopSplit>
				</DesktopArea>
			</DesktopWindow>
		</Figure>
	);
}
