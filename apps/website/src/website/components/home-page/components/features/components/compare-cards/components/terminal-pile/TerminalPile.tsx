import type { ReactElement } from 'react';

import type { Flag, Track } from '../../../../../../../figure/tellStory';
import { Pointer } from '../../../../../../../pointer/Pointer';
import { ShellWindow } from '../../../../../../../shell-window/ShellWindow';
import {
	bold,
	clock,
	cyan,
	dim,
	during,
	green,
	red,
	row,
	spinner,
	textRow,
	toned,
	type TerminalRow,
} from '../../../../../../../terminal-text/terminal-row';
import { SEARCH } from '../../compare-story';
import styles from './TerminalPile.module.css';

const { at, cue, clock: counting, track } = SEARCH;

// Agents at work the usual way, each in a terminal app's window of its own, named by the folder and
// the program as such an app names it. The jobs are those the Sidebar beside the pile lists. Rows are
// the Agents' own words, English in every page language.
const CLAUDE = 'shop — claude — 44×10';
const CODEX = 'shop — codex — 44×10';
const OPENCODE = 'shop — opencode — 44×10';

/** A window of the pile. One the person brings to the front says the place the pointer presses it at,
 * whether it is in front, and the step it has come up by. */
interface PileWindow {
	readonly job: string;
	readonly title: string;
	readonly rows: readonly TerminalRow[];
	readonly raised?: { readonly place: string; readonly front: Flag; readonly step: Track<string> };
}

// From the back of the pile to its front. The search one waits for the person, under the others.
const WINDOWS: readonly PileWindow[] = [
	{
		job: 'photos',
		title: 'shop — pi — 44×10',
		rows: [textRow('Compress product photos'), row`${dim('⠹ Working…')}`],
	},
	{
		job: 'tags',
		title: 'shop — grok — 44×10',
		rows: [textRow('Index product tags'), row`${dim('Thinking… 34s')}`],
	},
	{
		job: 'checkout',
		title: 'shop — agy — 44×10',
		rows: [textRow('Fix rounding in totals'), textRow('Totals now round once, at the end.')],
	},
	{
		job: 'docs',
		title: CLAUDE,
		rows: [
			row`${dim('❯')} Rewrite the quick start`,
			textRow('⏺ The quick start is rewritten.'),
			row`${dim('✻ Crunched for 3m 41s')}`,
		],
		raised: {
			place: 'pile-docs',
			front: track('off', ['first', 'on'], ['second', 'off']),
			step: track('0', ['first', '1']),
		},
	},
	{
		job: 'deps',
		title: CODEX,
		rows: [
			row`${dim('›')} Update dependencies`,
			row`${green('•')} ${bold('Ran')} pnpm update --latest`,
			row`${dim('• Working (')}${clock(counting('start', ['answered', 2000], 13, 48))}${dim(' • esc to interrupt)')}`,
		],
		raised: {
			place: 'pile-deps',
			front: track('off', ['second', 'on'], ['third', 'off']),
			step: track('0', ['second', '2']),
		},
	},
	{
		job: 'search',
		title: CODEX,
		rows: [
			row`${dim('›')} Speed up search`,
			...during(cue('start', 'asks'), [
				row`${green('•')} ${bold('Explored')} search.ts, index.ts`,
				row`${dim('• Working (31s • esc to interrupt)')}`,
			]),
			...during(cue('asks', 'answered'), [
				textRow(''),
				row`  ${bold('Would you like to run the following')}`,
				row`  ${bold('command?')}`,
				textRow(''),
				textRow('  $ pnpm add minisearch'),
				row`${cyan('› 1. Yes, proceed (y)')}`,
			]),
			...during(cue('answered'), [
				row`${green('•')} ${bold('Ran')} pnpm add minisearch`,
				row`${dim('• Working (')}${clock(counting('answered', ['answered', 2000], 2, 43))}${dim(' • esc to interrupt)')}`,
			]),
		],
		raised: {
			place: 'pile-search',
			front: track('off', ['found', 'on']),
			step: track('0', ['found', '5']),
		},
	},
	{
		job: 'search-tests',
		title: OPENCODE,
		rows: [
			row`${dim('┃')} Write search tests`,
			row`${dim('→ Read')} search.ts`,
			row`${dim('← Edit')} search.test.ts`,
		],
	},
	{
		job: 'passkeys',
		title: CLAUDE,
		rows: [
			row`${dim('❯')} Add passkey login`,
			textRow("⏺ I'll write the tests meanwhile."),
			row`⏺ ${bold('Write')}(passkey.test.ts)`,
			row`${spinner('claude')} ${toned('claude', 'Crunching…')} ${dim('(')}${clock(counting('start', ['answered', 2000], 13, 130))}${dim(')')}`,
		],
		raised: {
			place: 'pile-passkeys',
			front: track('off', ['fourth', 'on'], ['found', 'off']),
			step: track('0', ['fourth', '4']),
		},
	},
	{
		job: 'sign-in',
		title: OPENCODE,
		rows: [
			row`${dim('┃')} Build the sign-in page`,
			row`${dim('→ Read')} SignIn.tsx`,
			row`${dim('← Edit')} PasskeyButton.tsx`,
			row`${dim('$')} pnpm test sign-in`,
		],
		raised: {
			place: 'pile-sign-in',
			front: track('off', ['third', 'on'], ['fourth', 'off']),
			step: track('0', ['third', '3']),
		},
	},
	{
		job: 'passkey-api',
		title: CODEX,
		rows: [
			row`${dim('›')} Write the passkey API`,
			row`${green('•')} ${bold('Edited')} passkey.ts (${green('+148')} ${red('-0')})`,
			row`${dim('• Working (')}${clock(counting('start', ['answered', 2000], 13, 72))}${dim(' • esc to interrupt)')}`,
		],
		raised: {
			place: 'pile-api',
			front: track('on', ['first', 'off']),
			step: track('0'),
		},
	},
];

/** Plain terminal windows lying over each other, one of them asking the person something from under the
 * others: they bring one after the other to the front until they find it. It is a picture labelled by
 * `label`, as large as whatever holds it. */
export function TerminalPile({ label }: { label: string }): ReactElement {
	return (
		<div className={styles['pile']} role='img' aria-label={label}>
			{WINDOWS.map(({ job, title, rows, raised }) => (
				<div
					className={styles['window']}
					key={job}
					data-step={raised?.step.still}
					data-steps={raised?.step.track}
				>
					<ShellWindow title={title} rows={rows} front={raised?.front ?? false} />
					{raised === undefined ? null : (
						<span className={styles['place']} data-place={raised.place} />
					)}
				</div>
			))}
			<Pointer
				rest='pile-rest'
				places={track(
					'away',
					['asks', 'pile-rest'],
					['looks', 'pile-docs'],
					[['first', 650], 'pile-deps'],
					[['second', 650], 'pile-sign-in'],
					[['third', 650], 'pile-passkeys'],
					[['fourth', 750], 'pile-search'],
				)}
				presses={[at('first'), at('second'), at('third'), at('fourth'), at('found')]}
				enters={[cue('enter', ['enter', 700])]}
			/>
		</div>
	);
}
