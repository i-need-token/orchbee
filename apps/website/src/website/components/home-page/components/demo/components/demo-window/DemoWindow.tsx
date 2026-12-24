import type { ReactElement } from 'react';

import type { Cue } from '../../../../../cue/cue';
import { DesktopPanel } from '../../../../../desktop-panel/DesktopPanel';
import {
	DesktopSidebar,
	type DesktopSidebarWorkspace,
} from '../../../../../desktop-sidebar/DesktopSidebar';
import { DesktopTabStrip } from '../../../../../desktop-tab-strip/DesktopTabStrip';
import { DesktopWindow } from '../../../../../desktop-window/DesktopWindow';
import {
	bold,
	cyan,
	dim,
	during,
	green,
	inputRow,
	red,
	row,
	textRow,
	type TerminalRow,
} from '../../../../../terminal-text/terminal-row';
import { DEMO_PICTURE } from '../../demo-timeline';
import styles from './DemoWindow.module.css';

// A small job anyone who uses these Agents knows: a sign-in feature whose two halves Claude Code gives
// to Codex and OpenCode. Titles and terminal contents are the Agents' own words, English in every page
// language.

function cue(from: number, until?: number): Cue {
	return {
		from,
		...(until === undefined ? {} : { until }),
		shown: from <= DEMO_PICTURE && (until === undefined || DEMO_PICTURE < until),
	};
}

const BLANK = textRow('');

const LEAD_ROWS: readonly TerminalRow[] = [
	inputRow`${dim('❯')} Add passkey login. Give the API to Codex and the sign-in page to OpenCode.`,
	BLANK,
	...during(cue(1), [
		row`⏺ ${bold('Bash')}(orchbee agent start codex --task "Write the passkey API" …)`,
	]),
	...during(cue(2), [
		row`⏺ ${bold('Bash')}(orchbee agent start opencode --task "Build the sign-in page" …)`,
	]),
	...during(cue(3), [BLANK, textRow("⏺ Both are at work. I'll write the tests meanwhile.")]),
	...during(cue(4), [
		row`⏺ ${bold('Write')}(passkey.test.ts)`,
		row`${dim('  ⎿  Wrote 96 lines to passkey.test.ts')}`,
	]),
	...during(cue(7), [row`⏺ ${bold('Bash')}(orchbee agent wait codex opencode)`]),
	...during(cue(7, 12), [row`${dim('  ⎿  Running…')}`]),
	...during(cue(12), [
		row`${dim('  ⎿  … +24 lines (ctrl+o to expand)')}`,
		BLANK,
		row`⏺ ${bold('Passkey login works.')} All 214 tests pass.`,
		textRow('  Pull request #482 is ready for you.'),
	]),
];

// The Panel holds ten rows, so the first of them scroll away as Codex goes on.
const CODEX_ROWS: readonly TerminalRow[] = [
	...during(cue(0, 5), [inputRow`${dim('›')} Write the passkey API`, BLANK]),
	...during(cue(3, 5), [
		row`${green('•')} ${bold('Explored')}`,
		row`${dim('  └ ')}${cyan('Read')} auth.ts, schema.prisma`,
	]),
	...during(cue(4), [
		row`${green('•')} ${bold('Edited')} passkey.ts (${green('+148')} ${red('-0')})`,
	]),
	...during(cue(4, 5), [
		BLANK,
		row`${dim('•')} ${bold('Working')}${dim(' (1m 12s • esc to interrupt)')}`,
	]),
	...during(cue(5, 7), [
		BLANK,
		row`  ${bold('Would you like to run the following command?')}`,
		BLANK,
		textRow('  $ pnpm prisma migrate dev'),
		BLANK,
		row`${cyan('› 1. Yes, proceed (y)')}`,
		textRow('  2. No, and tell Codex what to do differently (esc)'),
	]),
	...during(cue(7), [
		row`${green('•')} ${bold('Ran')} pnpm prisma migrate dev`,
		row`${dim('  └ 1 migration applied')}`,
		BLANK,
	]),
	...during(cue(7, 10), [
		row`${dim('•')} ${bold('Working')}${dim(' (2m 04s • esc to interrupt)')}`,
	]),
	...during(cue(10), [textRow('• The passkey API is ready. 62 tests pass.')]),
];

const OPENCODE_ROWS: readonly TerminalRow[] = [
	inputRow`${dim('┃')} Build the sign-in page`,
	BLANK,
	...during(cue(3), [row`${dim('→ Read')} SignIn.tsx`]),
	...during(cue(4), [row`${dim('← Edit')} SignIn.tsx`]),
	...during(cue(5), [row`${dim('← Edit')} PasskeyButton.tsx`]),
	...during(cue(7), [row`${dim('$')} pnpm test sign-in`]),
	...during(cue(9), [BLANK, textRow('The sign-in page has a passkey button. 38 tests pass.')]),
];

const LEAD_STATES = '0:working 11:done';
const CODEX_STATES = '1:working 5:attention 7:working 10:done';
const OPENCODE_STATES = '2:working 9:done';
// The person goes to Codex to answer it, and is back at Claude Code when the window opens again.
const LEAD_HELD = '0:on 6:off 12:on';
const CODEX_HELD = '0:off 6:on 12:off';

const WORKSPACES: readonly DesktopSidebarWorkspace[] = [
	{
		name: 'passkeys',
		branch: 'feat/passkeys',
		selected: true,
		open: true,
		agents: [
			{
				title: 'Add passkey login',
				provider: 'Claude Code',
				state: 'working',
				states: LEAD_STATES,
				unread: false,
				current: true,
				currents: LEAD_HELD,
			},
			{
				title: 'Write the passkey API',
				provider: 'Codex',
				state: 'working',
				states: CODEX_STATES,
				unread: false,
				currents: CODEX_HELD,
				cue: cue(1),
			},
			{
				title: 'Build the sign-in page',
				provider: 'OpenCode',
				state: 'working',
				states: OPENCODE_STATES,
				unread: false,
				cue: cue(2),
			},
		],
	},
	{
		name: 'checkout',
		branch: 'fix/totals',
		agents: [
			{
				title: 'Fix rounding in totals',
				provider: 'Antigravity CLI',
				state: 'working',
				states: '0:working 11:done',
				unread: false,
			},
		],
	},
	{
		name: 'docs',
		branch: 'quick-start',
		agents: [{ title: 'Rewrite the quick start', provider: 'Grok', state: 'done', unread: false }],
	},
];

/**
 * The desktop application as the demo's script plays it: Claude Code at a task, the Panels of the two
 * Agents it starts opening to its right, and every Agent with its state in the Sidebar. It is a
 * picture labelled by `label`.
 */
export function DemoWindow({ label }: { label: string }): ReactElement {
	const started = cue(1);
	return (
		<DesktopWindow
			label={label}
			size='wide'
			sidebar={<DesktopSidebar project='shop' workspaces={WORKSPACES} />}
		>
			<DesktopTabStrip
				title='Add passkey login'
				state='working'
				states='0:working 5:attention 7:working 11:done'
			/>
			<div className={styles['panels']}>
				<DesktopPanel
					title='Add passkey login'
					state='working'
					states={LEAD_STATES}
					focus
					focuses={LEAD_HELD}
					rows={LEAD_ROWS}
				/>
				<div className={styles['started']} data-from={started.from} hidden={!started.shown}>
					<DesktopPanel
						title='Write the passkey API'
						state='working'
						states={CODEX_STATES}
						focuses={CODEX_HELD}
						rows={CODEX_ROWS}
					/>
					<DesktopPanel
						title='Build the sign-in page'
						state='working'
						states={OPENCODE_STATES}
						rows={OPENCODE_ROWS}
						cue={cue(2)}
					/>
				</div>
			</div>
		</DesktopWindow>
	);
}
