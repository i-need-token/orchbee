import type { ReactElement, ReactNode } from 'react';

import { DesktopPanel } from '../../../../../desktop-panel/DesktopPanel';
import {
	DesktopSidebar,
	type DesktopSidebarWorkspace,
} from '../../../../../desktop-sidebar/DesktopSidebar';
import { DesktopTabStrip } from '../../../../../desktop-tab-strip/DesktopTabStrip';
import { DesktopWindow } from '../../../../../desktop-window/DesktopWindow';
import { cueOf } from '../../../../../figure/figure-attributes';
import { Figure } from '../../../../../figure/Figure';
import { type Cue, tellStory } from '../../../../../figure/tellStory';
import { Pointer } from '../../../../../pointer/Pointer';
import {
	agyBanner,
	agyComposer,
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
import styles from './AttentionWindow.module.css';

// Five Agents at five jobs. One of them asks the person, who goes there, answers and is back at the
// next one that has something. Titles and terminal contents are English in every page language.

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

const EMAIL_ROWS: readonly TerminalRow[] = [
	...agyBanner('~/code/shop-worktrees/shorter-welcome'),
	row`${toned('agy', '>')} ${toned('agy', 'Make the welcome email shorter')}`,
	BLANK,
	row`${toned('agy-green', '●')} ${toned('agy-gold', 'Explored')} 1 file (welcome.tsx)`,
	row`${toned('agy-green', '●')} ${toned('agy-gold', 'Edited')} 1 file (welcome.tsx)`,
	row`${toned('agy-green', '●')} ${toned('agy-gold', 'Ran')} 1 command (pnpm test emails)`,
	BLANK,
	textRow('  The welcome email is down from nine paragraphs to three. All 12 tests pass.'),
	BLANK,
	...agyComposer('? for shortcuts'),
];

const WORKSPACES: readonly DesktopSidebarWorkspace[] = [
	{
		name: 'passkeys',
		branch: 'feat/passkeys',
		selected: track('on', ['opens', 'off']),
		changes: [{ added: 276, removed: 18 }],
		agents: [
			{
				title: 'Add passkey login',
				provider: 'Claude Code',
				state: 'working',
				current: track('on', ['opens', 'off']),
			},
		],
	},
	{
		name: 'checkout',
		branch: 'fix/totals',
		selected: track('off', ['opens', 'on'], ['seen', 'off']),
		changes: [{ added: 41, removed: 9 }],
		agents: [
			{
				title: 'Fix rounding in totals',
				provider: 'Codex',
				state: track('working', ['asks', 'attention'], ['answered', 'working']),
				current: track('off', ['opens', 'on'], ['seen', 'off']),
				place: 'checkout',
			},
		],
	},
	{
		name: 'emails',
		branch: 'shorter-welcome',
		selected: track('off', ['seen', 'on']),
		changes: [{ added: 22, removed: 64 }],
		agents: [
			{
				title: 'Shorten the welcome email',
				provider: 'Antigravity CLI',
				state: track('working', ['finishes', 'done']),
				current: track('off', ['seen', 'on']),
				place: 'emails',
			},
		],
	},
	{
		name: 'search',
		branch: 'faster-search',
		changes: [{ added: 130, removed: 47 }],
		agents: [{ title: 'Speed up search', provider: 'Grok', state: 'working' }],
	},
	{
		name: 'docs',
		branch: 'quick-start',
		changes: [{ added: 86, removed: 120 }],
		agents: [{ title: 'Rewrite the quick start', provider: 'OpenCode', state: 'working' }],
	},
];

/** What a Workspace shows beside the Sidebar while it is the selected one. */
function Shown({ during: shown, children }: { during: Cue; children: ReactNode }): ReactElement {
	return (
		<div className={styles['shown']} data-cut='' data-cue={cueOf(shown)}>
			{children}
		</div>
	);
}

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
		<Figure story={STORY} demo hidden={hidden}>
			<DesktopWindow
				label={label}
				size='wide'
				column={track(
					'sidebar',
					[['opens', 100], 'main'],
					[['answered', 500], 'sidebar'],
					[['seen', 100], 'main'],
				)}
				sidebar={<DesktopSidebar project='shop' workspaces={WORKSPACES} />}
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
				<Shown during={cue('start', 'opens')}>
					<DesktopTabStrip
						tabs={[{ title: 'Add passkey login', state: 'working', active: true }]}
					/>
					<DesktopPanel
						title='Add passkey login'
						state='working'
						focus
						alone
						rows={PASSKEY_ROWS}
						pinned={claudeComposer([CLAUDE_INPUT], [CLAUDE_WORKING])}
					/>
				</Shown>
				<Shown during={cue('opens', 'seen')}>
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
					<DesktopPanel
						title='Fix rounding in totals'
						state='attention'
						focus
						alone
						rows={CHECKOUT_ROWS}
					/>
				</Shown>
				<Shown during={cue('seen')}>
					<DesktopTabStrip
						tabs={[{ title: 'Shorten the welcome email', state: 'done', active: true }]}
					/>
					<DesktopPanel
						title='Shorten the welcome email'
						state='done'
						focus
						alone
						rows={EMAIL_ROWS}
					/>
				</Shown>
			</DesktopWindow>
		</Figure>
	);
}
