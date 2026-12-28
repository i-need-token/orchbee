import type { ReactElement } from 'react';

import { DesktopArea } from '../../../../../desktop-area/DesktopArea';
import {
	DesktopConversation,
	type DesktopConversationEntry,
} from '../../../../../desktop-conversation/DesktopConversation';
import { DesktopPanel } from '../../../../../desktop-panel/DesktopPanel';
import type { DesktopRailProject } from '../../../../../desktop-rail/DesktopRail';
import type { ListedProject } from '../../../../../desktop-project-list/DesktopProjectList';
import { DesktopSidebar } from '../../../../../desktop-sidebar/DesktopSidebar';
import { DesktopTabStrip } from '../../../../../desktop-tab-strip/DesktopTabStrip';
import { DesktopWindow } from '../../../../../desktop-window/DesktopWindow';
import { Figure } from '../../../../../figure/Figure';
import { tellStory } from '../../../../../figure/tellStory';
import { Pointer } from '../../../../../pointer/Pointer';
import {
	CLAUDE_INPUT,
	CLAUDE_WORKING,
	claudeBanner,
	claudeComposer,
	codexAsks,
	codexBanner,
	codexComposer,
} from '../../../../../terminal-text/agent-rows';
import {
	BLANK,
	bold,
	clock,
	codexBlock,
	cyan,
	dim,
	during,
	green,
	inputRow,
	red,
	row,
	spinner,
	textRow,
	toned,
	type TerminalRow,
} from '../../../../../terminal-text/terminal-row';

// Five Agents at five jobs. One of them asks the person, who goes there, answers and is back at the
// next one that has something, which Antigravity CLI tells in a conversation. Titles, and what the Agents
// say and are told, are English in every page language.

/** The story of the second demo. */
const STORY = tellStory(
	{
		asks: 1000,
		goes: 700,
		press: 850,
		opens: 120,
		reaches: 700,
		enter: 900,
		answered: 420,
		finishes: 1500,
		returns: 600,
		pressAgain: 850,
		seen: 120,
	},
	{ still: 'reaches', rest: 2800 },
);
const { at, cue, clock: counting, track } = STORY;

const PASSKEY_ROWS: readonly TerminalRow[] = [
	...claudeBanner('~/code/shop-worktrees/feat-passkeys'),
	inputRow`${dim('❯')} Add passkey login. Keep the password form working.`,
	BLANK,
	textRow(
		'⏺ I read the sign-in flow. Passkeys go beside the password form, and both end in the same',
	),
	textRow('  session, so nothing changes for people who keep their password.'),
	BLANK,
	textRow(dim('  Read 9 files, edited 3 files +212 -18')),
	BLANK,
	textRow('⏺ The API is in place. Next is the button on the sign-in page.'),
	BLANK,
	row`${dim('⏺')} Editing ${bold('1')} file +64…`,
	BLANK,
	row`${spinner('claude')} ${toned('claude', 'Brewing…')} ${dim('(')}${clock(counting('start', 'opens', 3, 192))}${dim(' · thinking)')}`,
];

const CHECKOUT_ROWS: readonly TerminalRow[] = [
	...codexBanner('~/code/shop-worktrees/fix-totals'),
	...codexBlock(row`${dim('›')} Fix rounding in totals. Old orders must keep their totals.`),
	BLANK,
	row`${green('•')} ${bold('Explored')}`,
	row`${dim('  └ ')}${cyan('Read')} totals.ts, order.ts, schema.prisma`,
	BLANK,
	row`${green('•')} ${bold('Edited')} schema.prisma (${green('+1')} ${red('-1')})`,
	row`${dim('    48 ')}${red('-  total     Float')}`,
	row`${dim('    48 ')}${green('+  total     Decimal  @db.Decimal(10, 2)')}`,
	BLANK,
	...during(cue('start', 'answered'), codexAsks('pnpm prisma migrate dev')),
	...during(cue('answered'), [
		row`${green('•')} ${bold('Ran')} pnpm prisma migrate dev`,
		textRow(dim('  └ 1 migration applied')),
		BLANK,
		row`${spinner('codex')} ${bold('Working')}${dim(' (')}${clock(counting('answered', 'seen', 5, 128))}${dim(' • esc to interrupt)')}`,
		BLANK,
		...codexComposer('~/code/shop-worktrees/fix-totals'),
	]),
];

const EMAIL_ENTRIES: readonly DesktopConversationEntry[] = [
	{ said: 'Make the welcome email shorter' },
	{ worked: 97 },
	{
		answered: ['The welcome email is down from nine paragraphs to three. All 12 tests pass.'],
	},
	{
		changed: [{ type: 'react', name: 'welcome.tsx', folder: 'emails', added: 14, removed: 52 }],
		added: 14,
		removed: 52,
	},
];

const CHECKOUT_STATE = track('working', ['asks', 'attention'], ['answered', 'working']);

const PROJECTS: readonly (ListedProject & DesktopRailProject)[] = [
	{
		name: 'shop',
		color: 'indigo',
		state: CHECKOUT_STATE,
		workspaces: [
			{
				name: 'passkeys',
				color: 'violet',
				branch: 'feat/passkeys',
				selected: track('on', ['opens', 'off']),
				agents: [
					{
						title: 'Add passkey login',
						state: 'working',
						current: track('on', ['opens', 'off']),
					},
				],
			},
			{
				name: 'checkout',
				color: 'blue',
				branch: 'fix/totals',
				selected: track('off', ['opens', 'on'], ['seen', 'off']),
				agents: [
					{
						title: 'Fix rounding in totals',
						state: CHECKOUT_STATE,
						current: track('off', ['opens', 'on'], ['seen', 'off']),
						place: 'checkout',
					},
				],
			},
			{
				name: 'emails',
				color: 'purple',
				branch: 'shorter-welcome',
				selected: track('off', ['seen', 'on']),
				agents: [
					{
						title: 'Shorten the welcome email',
						state: track('working', ['finishes', 'done']),
						current: track('off', ['seen', 'on']),
						place: 'emails',
					},
				],
			},
		],
	},
	{
		name: 'mobile app',
		color: 'teal',
		workspaces: [
			{
				name: 'search',
				color: 'teal',
				branch: 'faster-search',
				agents: [{ title: 'Speed up search', state: 'working' }],
			},
		],
	},
	{
		name: 'docs',
		color: 'purple',
		workspaces: [
			{
				name: 'quick-start',
				color: 'indigo',
				branch: 'shorter-start',
				agents: [{ title: 'Rewrite the quick start', state: 'working' }],
			},
		],
	},
];

/**
 * The second demo: the desktop application with five Agents in its Sidebar. One turns yellow, the
 * person goes there and answers it, and then to one that has finished. It is a picture labelled by
 * `label`.
 */
export function AttentionWindow({
	label,
	hidden,
}: {
	label: string;
	hidden: boolean;
}): ReactElement {
	return (
		<Figure story={STORY} hidden={hidden}>
			<DesktopWindow
				label={label}
				size='wide'
				column={track(
					'sidebar',
					[['opens', 100], 'main'],
					[['answered', 500], 'sidebar'],
					[['seen', 100], 'main'],
				)}
				projects={PROJECTS}
				sidebar={<DesktopSidebar projects={PROJECTS} />}
				pointer={
					<Pointer
						places={track(
							'away',
							[['goes', -500], 'rest'],
							['goes', 'checkout'],
							['reaches', 'rest'],
							['returns', 'emails'],
						)}
						presses={[at('press'), at('pressAgain')]}
						enters={[cue('enter', ['enter', 700])]}
					/>
				}
			>
				<DesktopArea
					cue={cue('start', 'opens')}
					strip={
						<DesktopTabStrip
							tabs={[{ title: 'Add passkey login', state: 'working', active: true }]}
						/>
					}
				>
					<DesktopPanel
						title='Add passkey login'
						state='working'
						focus
						rows={PASSKEY_ROWS}
						pinned={claudeComposer([CLAUDE_INPUT], [CLAUDE_WORKING])}
					/>
				</DesktopArea>
				<DesktopArea
					cue={cue('opens', 'seen')}
					strip={
						<DesktopTabStrip
							tabs={[
								{
									title: 'Fix rounding in totals',
									state: track('attention', ['answered', 'working']),
									active: true,
								},
								{ title: 'pnpm dev' },
							]}
						/>
					}
				>
					<DesktopPanel
						title='Fix rounding in totals'
						state={track('attention', ['answered', 'working'])}
						focus
						rows={CHECKOUT_ROWS}
					/>
				</DesktopArea>
				<DesktopArea
					cue={cue('seen')}
					strip={
						<DesktopTabStrip
							tabs={[{ title: 'Shorten the welcome email', state: 'done', active: true }]}
						/>
					}
				>
					<DesktopPanel title='Shorten the welcome email' state='done' focus view='conversation'>
						<DesktopConversation
							entries={EMAIL_ENTRIES}
							writes={{ state: 'done', context: 0.11 }}
						/>
					</DesktopPanel>
				</DesktopArea>
			</DesktopWindow>
		</Figure>
	);
}
