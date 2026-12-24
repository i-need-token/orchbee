import type { ReactElement } from 'react';

import { AgentMark } from '../../../../../agent-mark/AgentMark';
import { AGENT_MARK_DRAWINGS } from '../../../../../agent-mark/agent-mark-drawings';
import { DesktopPanel } from '../../../../../desktop-panel/DesktopPanel';
import { DesktopSidebar } from '../../../../../desktop-sidebar/DesktopSidebar';
import { DesktopTabStrip } from '../../../../../desktop-tab-strip/DesktopTabStrip';
import { DesktopWindow } from '../../../../../desktop-window/DesktopWindow';
import { Figure } from '../../../../../figure/Figure';
import { cueOf, present, trackOf } from '../../../../../figure/figure-attributes';
import { tellStory } from '../../../../../figure/tellStory';
import { Pointer } from '../../../../../pointer/Pointer';
import { StateGlyph } from '../../../../../state-glyph/StateGlyph';
import { TerminalText } from '../../../../../terminal-text/TerminalText';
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
import { TuiSidebar, type TuiSidebarWorkspace } from '../../../../../tui-sidebar/TuiSidebar';
import { TuiTabStrip } from '../../../../../tui-tab-strip/TuiTabStrip';
import { TuiWindow } from '../../../../../tui-window/TuiWindow';
import styles from './SessionWindows.module.css';

// The passkey job the first demo tells, while its tests run: the person closes the app's window, looks
// at the same Agents from a terminal, and finds them finished when the app is open again. Titles and
// terminal contents are the Agents' own words, English in every page language.
const FOLDER = '~/code/shop-worktrees/feat-passkeys';

const STORY = tellStory(
	{
		goes: 1000,
		press: 850,
		closed: 120,
		types: 1100,
		typed: 1300,
		opens: 450,
		api: 1100,
		done: 1500,
		back: 1300,
	},
	{ still: 'done', rest: 3000 },
);
const { at, cue, clock: counting, track, typing } = STORY;

const JOB_STATE = track('working', ['done', 'done']);

const AGENTS: TuiSidebarWorkspace['agents'] = [
	{ title: 'Add passkey login', provider: 'Claude Code', state: JOB_STATE, current: true },
	{ title: 'Write the passkey API', provider: 'Codex', state: track('working', ['api', 'done']) },
	{ title: 'Build the sign-in page', provider: 'Antigravity CLI', state: 'done' },
];

const WORKSPACES: readonly TuiSidebarWorkspace[] = [
	{
		name: 'passkeys',
		branch: 'feat/passkeys',
		selected: true,
		changes: [{ added: 318, removed: 31 }],
		agents: AGENTS,
	},
	{
		name: 'checkout',
		branch: 'fix/totals',
		changes: [{ added: 41, removed: 9 }],
		agents: [{ title: 'Fix rounding in totals', provider: 'Grok', state: 'working' }],
	},
	{
		name: 'docs',
		branch: 'quick-start',
		changes: [{ added: 86, removed: 120 }],
		agents: [{ title: 'Rewrite the quick start', provider: 'OpenCode', state: 'working' }],
	},
];

const ROWS: readonly TerminalRow[] = [
	...claudeBanner(FOLDER),
	inputRow`${dim('❯')} Put both parts together and test.`,
	BLANK,
	...during(cue('start', 'done'), [
		row`${dim('⏺')} Running ${bold('1')} shell command…`,
		textRow(dim('  ⎿  $ pnpm test')),
		BLANK,
		row`${spinner('claude')} ${toned('claude', 'Testing…')} ${dim('(')}${clock(counting('start', 'done', 52, 130))}${dim(')')}`,
	]),
	...during(cue('done'), [
		textRow(dim('  Ran 1 shell command')),
		BLANK,
		row`⏺ ${bold('Passkey login works.')}`,
		textRow('  All 214 tests pass.'),
		BLANK,
		row`${toned('claude', '✻')} ${dim('Brewed for 3m 02s')}`,
	]),
];

const PINNED: readonly TerminalRow[] = claudeComposer(
	[CLAUDE_INPUT],
	[...during(cue('start', 'done'), [CLAUDE_WORKING]), ...during(cue('done'), [CLAUDE_READY])],
);

const SHELL_ROWS: readonly TerminalRow[] = [
	row`dev@laptop ~ % ${typed('ssh mac-mini -t orchbee', typing('types', 'typed'))}${CURSOR}`,
];

/**
 * The same Agents in the desktop application and in the terminal interface, side by side, each window
 * under its name (`appName`, `terminalName`). The person closes the first, whose place then shows the
 * Agents at work and says that they go on (`closedNote`), and opens the second; when the job is done, both show it. Each
 * lays out at its own size and runs on past its panel's right and bottom edges. It is a picture
 * labelled by `label`, as tall as whatever holds it.
 */
export function SessionWindows({
	label,
	appName,
	closedNote,
	terminalName,
}: {
	label: string;
	appName: string;
	closedNote: string;
	terminalName: string;
}): ReactElement {
	const open = track('on', ['closed', 'off'], ['back', 'on']);
	return (
		<Figure story={STORY}>
			<div className={styles['windows']}>
				<div className={styles['panel']}>
					<p className={styles['name']}>{appName}</p>
					<div
						className={styles['closed']}
						data-cue={cueOf(cue(['closed', 250], 'back'))}
						data-theme='light'
					>
						<div className={styles['agents']} aria-hidden='true'>
							{AGENTS.map(({ title, provider, state }) => {
								const drawing = AGENT_MARK_DRAWINGS.get(provider);
								return (
									<span key={title} className={styles['agent']}>
										<StateGlyph state={state} host='desktop' />
										{title}
										{drawing === undefined ? null : <AgentMark drawing={drawing} current />}
									</span>
								);
							})}
						</div>
						<p className={styles['note']}>{closedNote}</p>
					</div>
					<div className={styles['app']} data-open={present(open)} data-opens={trackOf(open)}>
						<DesktopWindow
							label={label}
							size='full'
							sidebar={<DesktopSidebar project='shop' workspaces={WORKSPACES} />}
							closePlace='close-app'
						>
							<DesktopTabStrip tabs={[{ title: 'Add passkey login', state: JOB_STATE }]} />
							<DesktopPanel
								title='Add passkey login'
								state={JOB_STATE}
								focus
								alone
								rows={ROWS}
								pinned={PINNED}
							/>
						</DesktopWindow>
					</div>
					<Pointer
						places={track(
							'away',
							[['goes', -500], 'rest'],
							['goes', 'close-app'],
							[['closed', 500], 'away'],
						)}
						presses={[at('press')]}
					/>
				</div>
				<div className={styles['panel']}>
					<p className={styles['name']}>{terminalName}</p>
					<div className={styles['terminal']}>
						<TuiWindow
							label={label}
							sidebar={<TuiSidebar project='shop' workspaces={WORKSPACES} />}
							shell={{
								title: 'dev@laptop — zsh',
								screen: <TerminalText rows={SHELL_ROWS} host='console' />,
								shows: cue('start', 'opens'),
								opens: cue('opens'),
							}}
						>
							<TuiTabStrip title='Add passkey login' state={JOB_STATE} />
							<TerminalText rows={ROWS} pinned={PINNED} agent host='terminal' />
						</TuiWindow>
					</div>
				</div>
			</div>
		</Figure>
	);
}
