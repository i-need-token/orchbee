import { sourceControlMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { committed } from '../../../../../desktop-diff/committed';
import { DesktopDiff, type DiffLine } from '../../../../../desktop-diff/DesktopDiff';
import { DesktopFileBar } from '../../../../../desktop-file-bar/DesktopFileBar';
import { DesktopFloatingWindow } from '../../../../../desktop-floating-window/DesktopFloatingWindow';
import { DesktopPanel } from '../../../../../desktop-panel/DesktopPanel';
import { DesktopTabStrip } from '../../../../../desktop-tab-strip/DesktopTabStrip';
import { DesktopWindow } from '../../../../../desktop-window/DesktopWindow';
import { cueOf } from '../../../../../figure/figure-attributes';
import { Figure } from '../../../../../figure/Figure';
import { tellStory } from '../../../../../figure/tellStory';
import { Pointer } from '../../../../../pointer/Pointer';
import { agyBanner, agyComposer } from '../../../../../terminal-text/agent-rows';
import {
	BLANK,
	dim,
	row,
	textRow,
	type TerminalRow,
} from '../../../../../terminal-text/terminal-row';
import styles from './ReviewWindow.module.css';

/** The story of a review: the person reads what an Agent changed, file by file, and commits it. */
const STORY = tellStory(
	{
		goes: 1000,
		press: 850,
		opens: 100,
		goesOn: 2000,
		pressOn: 750,
		opensNext: 100,
		goesToMessage: 1900,
		pressMessage: 800,
		types: 250,
		typed: 1400,
		goesToCommit: 250,
		pressCommit: 700,
		committed: 250,
	},
	{ still: ['opens', 1000], rest: 3000 },
);
const { at, cue, track, typing } = STORY;

// Code, names and terminal contents are English in every page language.
const TOTALS = 'totals.ts';
const TESTS = 'totals.test.ts';

const TOTALS_LINES: readonly DiffLine[] = [
	" import type { Item } from './item';",
	' ',
	' export function total(items: Item[]): number {',
	' \tlet sum = 0;',
	' \tfor (const item of items) {',
	'-\t\tsum += ⟦round(⟧item.price * item.count⟦)⟧;',
	'+\t\tsum += item.price * item.count;',
	' \t}',
	'-\treturn sum;',
	'+\treturn ⟦round(⟧sum⟦)⟧;',
	' }',
	' ',
	' /** To whole cents. */',
	' function round(value: number): number {',
	' \treturn Math.round(value * 100) / 100;',
	' }',
];

const TESTS_LINES: readonly DiffLine[] = [
	" import { expect, test } from 'vitest';",
	" import { total } from './totals';",
	" import { cup, tea } from './samples';",
	' ',
	" test('adds up a cart', () => {",
	' \texpect(total([tea, cup])).toBe(38.5);',
	' });',
	'+⟦⟧',
	"+⟦test('rounds once, at the end', () => {⟧",
	'+⟦\tconst pin = { price: 0.124, count: 1 };⟧',
	'+⟦\texpect(total([pin, pin, pin])).toBe(0.37);⟧',
	'+⟦});⟧',
];

const AGENT_ROWS: readonly TerminalRow[] = [
	...agyBanner('~/code/shop-worktrees/fix-totals'),
	row`${dim('>')} Fix the rounding in the cart's totals.`,
	BLANK,
	textRow('Totals now round once, at the end. I added a test'),
	textRow('for it, and all 214 tests pass.'),
];

const CHANGES = [
	{
		name: TOTALS,
		type: 'typescript',
		folder: 'src/cart',
		status: 'modified',
		selected: track('off', ['opens', 'on'], ['opensNext', 'off']),
		place: 'change-totals',
	},
	{
		name: TESTS,
		type: 'typescript-test',
		folder: 'src/cart',
		status: 'modified',
		selected: track('off', ['opensNext', 'on']),
		place: 'change-tests',
	},
	{ name: 'Receipt.tsx', type: 'react', folder: 'src/checkout', status: 'modified' },
	{ name: 'samples.ts', type: 'typescript', folder: 'src/cart', status: 'untracked' },
] as const;

/**
 * The desktop application with its Sidebar hidden, where a change is reviewed: the terminal of the
 * Agent that made it, over it the floating window with the changes of the file the person opened, and
 * beside both the File Bar, whose Source Control lists every changed file and commits them. It is as
 * large as whatever holds it, and the File Bar takes the whole window where little room is left. It is a
 * picture labelled by `label`.
 */
export function ReviewWindow({ label }: { label: string }): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	const titleOf = (name: string): string =>
		t(sourceControlMessages.changeTitle, { name, version: 'workingTree' });
	return (
		<Figure story={STORY}>
			<DesktopWindow
				label={label}
				size='fit'
				fileBar={
					<DesktopFileBar
						repository='shop'
						branch='fix/totals'
						changes={CHANGES}
						commit={{
							message: 'Round totals once, at the end',
							typing: typing('types', 'typed'),
							focus: track('off', ['pressMessage', 'on'], ['pressCommit', 'off']),
							empty: cue('start', 'types'),
							written: cue('types', 'committed'),
							before: cue('start', 'committed'),
							after: cue('committed'),
							messagePlace: 'message',
							commitPlace: 'commit',
						}}
					/>
				}
				pointer={
					<Pointer
						places={track(
							'away',
							[['goes', -500], 'rest'],
							['goes', 'change-totals'],
							[['opens', 500], 'rest'],
							['goesOn', 'change-tests'],
							[['opensNext', 500], 'rest'],
							['goesToMessage', 'message'],
							['goesToCommit', 'commit'],
							[['committed', 600], 'away'],
						)}
						presses={[at('press'), at('pressOn'), at('pressMessage'), at('pressCommit')]}
					/>
				}
			>
				<DesktopTabStrip
					tabs={[{ title: 'Fix cart totals', state: 'done' }]}
					sidebarHidden
					end='file-bar'
				/>
				<DesktopPanel
					title='Fix cart totals'
					state='done'
					focus
					alone
					rows={AGENT_ROWS}
					pinned={agyComposer('? for shortcuts')}
				/>
				<DesktopFloatingWindow cue={cue('opens')}>
					<div className={styles['shown']} data-cut='' data-cue={cueOf(cue('opens', 'opensNext'))}>
						<DesktopTabStrip
							tabs={[{ title: titleOf(TOTALS), file: 'typescript', passing: true }]}
							end='floating'
						/>
					</div>
					<div className={styles['shown']} data-cut='' data-cue={cueOf(cue('opensNext'))}>
						<DesktopTabStrip
							tabs={[{ title: titleOf(TESTS), file: 'typescript-test', passing: true }]}
							end='floating'
						/>
					</div>
					<DesktopDiff lines={TOTALS_LINES} cue={cue('opens', 'opensNext')} />
					<DesktopDiff lines={TESTS_LINES} cue={cue('opensNext', 'committed')} />
					<DesktopDiff lines={committed(TESTS_LINES)} cue={cue('committed')} />
				</DesktopFloatingWindow>
			</DesktopWindow>
		</Figure>
	);
}
