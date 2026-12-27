import type { ReactElement } from 'react';

import { ShellWindow } from '../../../../../../../shell-window/ShellWindow';
import {
	bold,
	cyan,
	dim,
	green,
	red,
	row,
	spinner,
	textRow,
	toned,
	type TerminalRow,
} from '../../../../../../../terminal-text/terminal-row';
import styles from './TerminalPile.module.css';

// Agents at work the usual way, each in a terminal app's window of its own, named by the folder and
// the program as such an app names it. The jobs are those the Sidebar beside the pile lists. Rows are
// the Agents' own words, English in every page language.
const CLAUDE = 'shop — claude — 44×10';
const CODEX = 'shop — codex — 44×10';
const OPENCODE = 'shop — opencode — 44×10';

/** A window of the pile. */
interface PileWindow {
	readonly job: string;
	readonly title: string;
	readonly rows: readonly TerminalRow[];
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
	},
	{
		job: 'deps',
		title: CODEX,
		rows: [
			row`${dim('›')} Update dependencies`,
			row`${green('•')} ${bold('Ran')} pnpm update --latest`,
			row`${dim('• Working (56s • esc to interrupt)')}`,
		],
	},
	{
		job: 'search',
		title: CODEX,
		rows: [
			row`${dim('›')} Speed up search`,
			textRow(''),
			row`  ${bold('Would you like to run the following')}`,
			row`  ${bold('command?')}`,
			textRow(''),
			textRow('  $ pnpm add minisearch'),
			row`${cyan('› 1. Yes, proceed (y)')}`,
		],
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
			row`${spinner('claude')} ${toned('claude', 'Crunching…')} ${dim('(2m 18s)')}`,
		],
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
	},
	{
		job: 'passkey-api',
		title: CODEX,
		rows: [
			row`${dim('›')} Write the passkey API`,
			row`${green('•')} ${bold('Edited')} passkey.ts (${green('+148')} ${red('-0')})`,
			row`${dim('• Working (1m 20s • esc to interrupt)')}`,
		],
	},
];

/** Plain terminal windows lying over each other, the last of them in front and one of them asking the
 * person something from under the others. It is a picture labelled by `label`, as large as whatever
 * holds it. */
export function TerminalPile({ label }: { label: string }): ReactElement {
	return (
		<div className={styles['pile']} role='img' aria-label={label}>
			{WINDOWS.map(({ job, title, rows }, index) => (
				<div className={styles['window']} key={job}>
					<ShellWindow title={title} rows={rows} front={index === WINDOWS.length - 1} />
				</div>
			))}
		</div>
	);
}
