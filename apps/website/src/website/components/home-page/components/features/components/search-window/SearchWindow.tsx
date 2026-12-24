import {
	agentObservationMessages,
	agentStartMessages,
	fileSearchMessages,
	useOrchbeeIntl,
	workbenchMessages,
} from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { Codicon } from '../../../../../codicon/Codicon';
import { DesktopFileIcon } from '../../../../../desktop-file-icon/DesktopFileIcon';
import { DesktopPanel } from '../../../../../desktop-panel/DesktopPanel';
import { DesktopSearch } from '../../../../../desktop-search/DesktopSearch';
import { DesktopTabStrip } from '../../../../../desktop-tab-strip/DesktopTabStrip';
import { DesktopWindow } from '../../../../../desktop-window/DesktopWindow';
import { cueOf } from '../../../../../figure/figure-attributes';
import { Figure } from '../../../../../figure/Figure';
import { tellStory } from '../../../../../figure/tellStory';
import { PressedKey } from '../../../../../pressed-key/PressedKey';
import { StateGlyph } from '../../../../../state-glyph/StateGlyph';
import {
	CLAUDE_INPUT,
	CLAUDE_READY,
	claudeBanner,
	claudeComposer,
	codexBanner,
	codexComposer,
} from '../../../../../terminal-text/agent-rows';
import {
	BLANK,
	bold,
	clock,
	codexBlock,
	dim,
	green,
	inputRow,
	red,
	row,
	spinner,
	textRow,
	toned,
	type TerminalRow,
} from '../../../../../terminal-text/terminal-row';
import styles from './SearchWindow.module.css';

const QUERY = 'totals';
const HERE = 'Write the passkey API';
const THERE = 'Fix rounding in totals';

/** The story of the search: the person opens it over the Agent they watch, sees who waits for them,
 * types a word and is at the Agent they meant. */
const STORY = tellStory(
	{ press: 1000, opens: 400, types: 1900, typed: 800, finds: 150, enters: 1700, goes: 400 },
	{ still: ['finds', 900], rest: 2800 },
);
const { cue, clock: counting, typing } = STORY;

const HERE_ROWS: readonly TerminalRow[] = [
	...codexBanner('~/code/shop-worktrees/passkeys'),
	...codexBlock(row`${dim('›')} ${HERE}`),
	BLANK,
	row`${green('•')} ${bold('Edited')} passkey.ts (${green('+148')} ${red('-0')})`,
	BLANK,
	row`${dim('•')} ${bold('Running')} pnpm test passkey`,
	BLANK,
	row`${spinner('codex')} ${bold('Working')}${dim(' (')}${clock(counting('start', 'goes', 7, 184))}${dim(' • esc to interrupt)')}`,
	BLANK,
	...codexComposer('~/code/shop-worktrees/passkeys'),
];

const THERE_ROWS: readonly TerminalRow[] = [
	...claudeBanner('~/code/shop-worktrees/fix-totals'),
	inputRow`${dim('❯')} Fix the rounding in the cart's totals.`,
	BLANK,
	textRow(dim('  Edited 2 files +12 -3, ran 1 shell command')),
	BLANK,
	textRow('⏺ Totals are rounded once now, at the end. No cart is a cent off, and 41 tests pass.'),
	BLANK,
	row`${toned('claude', '✻')} ${dim('Cooked for 2m 10s · done 9:38 AM')}`,
];

/**
 * The desktop application with its Search open over an Agent's terminal: first the Agents that wait for
 * the person, then what matches the word they type, and with Enter the Agent they looked for. It is a
 * picture labelled by `label`.
 */
export function SearchWindow({ label }: { label: string }): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	const command = <Codicon name='terminal' />;
	return (
		<Figure story={STORY}>
			<DesktopWindow
				label={label}
				size='fit'
				over={
					<>
						<DesktopSearch
							query={QUERY}
							typing={typing('types', 'typed')}
							finds={cue('finds')}
							cue={cue('opens', 'goes')}
							waiting={[
								{
									icon: <StateGlyph state='attention' host='desktop' />,
									label: 'Speed up search',
									detail: 'Grok · search',
									end: t(agentObservationMessages.statusNeedsAttention),
								},
								{
									icon: <StateGlyph state='done' host='desktop' />,
									label: 'Rewrite the quick start',
									detail: 'OpenCode · docs',
									end: t(agentObservationMessages.statusSucceeded),
								},
							]}
							suggested={[
								{ icon: command, label: t(agentStartMessages.title), keys: '⇧⌘G' },
								{
									icon: command,
									label: t(workbenchMessages.projectCreateWorkspace),
									keys: '⇧⌘N',
								},
								{ icon: command, label: t(fileSearchMessages.goToFile), keys: '⌘P' },
								{
									icon: command,
									label: t(workbenchMessages.searchFilterSettings),
									keys: '⌘,',
								},
							]}
							found={[
								{
									kind: 'agents',
									icon: <StateGlyph state='done' host='desktop' />,
									label: THERE,
									detail: 'Claude Code · fix-totals',
									end: t(agentObservationMessages.statusSucceeded),
								},
								{
									kind: 'workspaces',
									icon: <Codicon name='folder' />,
									label: 'fix-totals',
									detail: 'shop',
								},
								{
									kind: 'files',
									icon: <DesktopFileIcon type='typescript' />,
									label: 'cart-totals.ts',
									detail: 'src/cart',
								},
								{
									kind: 'files',
									icon: <DesktopFileIcon type='typescript-test' />,
									label: 'cart-totals.test.ts',
									detail: 'src/cart',
								},
							]}
						/>
						<span className={styles['keys']}>
							<PressedKey keys='⇧ ⌘ K' cue={cue('press', ['press', 800])} />
							<PressedKey keys='Enter ↵' cue={cue('enters', ['enters', 700])} />
						</span>
					</>
				}
			>
				<DesktopTabStrip
					tabs={[
						{ title: HERE, state: 'working', active: true, cue: cue('start', 'goes') },
						{ title: THERE, state: 'done', active: true, cue: cue('goes') },
					]}
					sidebarHidden
					end='cut'
				/>
				<div className={styles['views']}>
					<div className={styles['view']} data-cue={cueOf(cue('start', 'goes'))}>
						<DesktopPanel title={HERE} state='working' focus alone rows={HERE_ROWS} />
					</div>
					<div className={styles['view']} data-cue={cueOf(cue('goes'))}>
						<DesktopPanel
							title={THERE}
							state='done'
							focus
							alone
							rows={THERE_ROWS}
							pinned={claudeComposer([CLAUDE_INPUT], [CLAUDE_READY])}
						/>
					</div>
				</div>
			</DesktopWindow>
		</Figure>
	);
}
