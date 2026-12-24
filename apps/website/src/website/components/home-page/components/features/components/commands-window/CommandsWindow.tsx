import type { ReactElement } from 'react';

import { DesktopPanel } from '../../../../../desktop-panel/DesktopPanel';
import { DesktopTabStrip } from '../../../../../desktop-tab-strip/DesktopTabStrip';
import { DesktopWindow } from '../../../../../desktop-window/DesktopWindow';
import { Figure } from '../../../../../figure/Figure';
import { tellStory } from '../../../../../figure/tellStory';
import {
	CLAUDE_INPUT,
	CLAUDE_READY,
	CLAUDE_WORKING,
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
	during,
	green,
	inputRow,
	row,
	spinner,
	textRow,
	toned,
	type TerminalRow,
} from '../../../../../terminal-text/terminal-row';
import styles from './CommandsWindow.module.css';

const FOLDER = '~/code/shop-worktrees/gift-cards';

/** The story of the commands: Codex starts Claude Code on the page, waits for its answer, finds a hole in
 * it and sends it back once. */
const STORY = tellStory(
	{
		starts: 900,
		opens: 900,
		waits: 1000,
		finishes: 1900,
		reads: 500,
		sends: 1400,
		again: 700,
		finishesAgain: 1900,
		done: 700,
	},
	{ still: ['opens', 700], rest: 3200 },
);
const { cue, clock: counting, track } = STORY;

const LEAD_ROWS: readonly TerminalRow[] = [
	...codexBanner(FOLDER),
	...codexBlock(row`${dim('›')} Add gift cards. Give the page to Claude.`),
	BLANK,
	...during(cue('starts', 'waits'), [
		row`${dim('•')} ${bold('Running')} orchbee agent start claude`,
		row`${dim('  │ ')}--split down --task "Build the page"`,
		BLANK,
	]),
	...during(cue('waits', 'reads'), [
		row`${dim('•')} ${bold('Running')} orchbee agent wait claude`,
		BLANK,
	]),
	...during(cue('reads'), [textRow('• Claude is done, but takes expired cards.'), BLANK]),
	...during(cue('sends', ['again', 1000]), [
		row`${dim('•')} ${bold('Running')} orchbee agent send claude`,
		row`${dim('  │ ')}"Refuse expired cards."`,
		BLANK,
	]),
	...during(cue(['again', 1000], 'done'), [
		row`${dim('•')} ${bold('Running')} orchbee agent wait claude`,
		BLANK,
	]),
	...during(cue('done'), [textRow('• Gift cards work. All 232 tests pass.'), BLANK]),
	...during(cue('start', 'done'), [
		row`${spinner('codex')} ${bold('Working')}${dim(' (')}${clock(counting('start', 'done', 228))}${dim(' • esc to interrupt)')}`,
		BLANK,
	]),
	...codexComposer(FOLDER),
];

const PAGE_ROWS: readonly TerminalRow[] = [
	...claudeBanner(FOLDER),
	inputRow`${dim('❯')} Build the page`,
	BLANK,
	...during(cue(['waits', 200], ['waits', 1200]), [
		row`${dim('⏺')} Editing ${bold('2')} files +96…`,
		BLANK,
	]),
	...during(cue(['waits', 1200], 'finishes'), [
		row`${dim('⏺')} Edited ${bold('2')} files +96, running ${bold('1')} shell command…`,
		BLANK,
	]),
	...during(cue('finishes'), [textRow('⏺ The page is ready. 24 tests pass.'), BLANK]),
	...during(cue('again'), [inputRow`${dim('❯')} Refuse expired cards.`, BLANK]),
	...during(cue(['again', 700], 'finishesAgain'), [
		row`${dim('⏺')} Editing ${bold('1')} file +9…`,
		BLANK,
	]),
	...during(cue('finishesAgain'), [
		row`⏺ Expired cards are refused. ${green('26')} tests pass.`,
		BLANK,
	]),
	...during(cue('opens', 'finishes'), [
		row`${spinner('claude')} ${toned('claude', 'Percolating…')} ${dim('(')}${clock(counting('opens', 'finishes', 118))}${dim(')')}`,
	]),
	...during(cue('again', 'finishesAgain'), [
		row`${spinner('claude')} ${toned('claude', 'Percolating…')} ${dim('(')}${clock(counting('again', 'finishesAgain', 41))}${dim(')')}`,
	]),
];

const PAGE_COMPOSER: readonly TerminalRow[] = claudeComposer(
	[CLAUDE_INPUT],
	[
		...during(cue('start', 'finishes'), [CLAUDE_WORKING]),
		...during(cue('finishes', 'again'), [CLAUDE_READY]),
		...during(cue('again', 'finishesAgain'), [CLAUDE_WORKING]),
		...during(cue('finishesAgain'), [CLAUDE_READY]),
	],
);

const LEAD_STATE = track('working', ['done', 'done']);
const PAGE_STATE = track(
	'working',
	['finishes', 'done'],
	['again', 'working'],
	['finishesAgain', 'done'],
);

/**
 * The desktop application with two Panels, one over the other: Codex runs a command, and the Claude
 * Code it starts opens below and works; it waits for the answer, reads it and sends one more line. It
 * is a picture labelled by `label`.
 */
export function CommandsWindow({ label }: { label: string }): ReactElement {
	return (
		<Figure story={STORY}>
			<DesktopWindow label={label} size='fit'>
				<DesktopTabStrip
					tabs={[{ title: 'Add gift cards', state: LEAD_STATE }]}
					sidebarHidden
					end='cut'
				/>
				<div className={styles['panels']}>
					<DesktopPanel
						title='Add gift cards'
						state={LEAD_STATE}
						focus
						alone={track('on', ['opens', 'off'])}
						rows={LEAD_ROWS}
					/>
					<DesktopPanel
						title='Build the gift card page'
						state={PAGE_STATE}
						rows={PAGE_ROWS}
						pinned={PAGE_COMPOSER}
						cue={cue('opens')}
					/>
				</div>
			</DesktopWindow>
		</Figure>
	);
}
