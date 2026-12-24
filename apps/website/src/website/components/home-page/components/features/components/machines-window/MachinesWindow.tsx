import type { ReactElement } from 'react';

import { DesktopPanel } from '../../../../../desktop-panel/DesktopPanel';
import {
	DesktopSidebar,
	type DesktopSidebarWorkspace,
} from '../../../../../desktop-sidebar/DesktopSidebar';
import { DesktopTabStrip } from '../../../../../desktop-tab-strip/DesktopTabStrip';
import { DesktopWindow } from '../../../../../desktop-window/DesktopWindow';
import { Figure } from '../../../../../figure/Figure';
import { tellStory } from '../../../../../figure/tellStory';
import type { Machine } from '../../../../../machine-mark/MachineMark';
import {
	CLAUDE_INPUT,
	CLAUDE_READY,
	CLAUDE_WORKING,
	claudeComposer,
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
import styles from './MachinesWindow.module.css';

/** The story of three computers: an Agent on each works, and those on the other two finish. */
const STORY = tellStory(
	{ builds: 900, measures: 1500, tests: 900, measured: 1100, compared: 1000, passes: 1500 },
	{ still: 'passes', rest: 3600 },
);
const { cue, clock: counting, track } = STORY;

// The port the picture of the 48 Agents tells, with two more computers saved to its Session: a Linux
// server that measures it and a Mac that tests it. Names and terminal contents are English in every
// page language.
const LOCAL: Machine = { name: 'local' };
const BUILD_BOX: Machine = { name: 'build-box', color: 'violet' };
const MAC_MINI: Machine = { name: 'mac-mini', color: 'teal' };

const MEASURING = track('working', ['compared', 'done']);
const TESTING = track('working', ['passes', 'done']);

const WORKSPACES: readonly DesktopSidebarWorkspace[] = [
	{
		name: 'port-rust',
		branch: 'port/rust',
		ahead: 3,
		machine: LOCAL,
		agents: [
			{ title: 'Port part A', provider: 'OpenCode', state: 'done' },
			{ title: 'Port part B', provider: 'Antigravity CLI', state: 'working' },
			{ title: 'Port part C', provider: 'Codex', state: 'working' },
		],
	},
	{
		name: 'tolva',
		branch: 'port/rust',
		selected: true,
		machine: BUILD_BOX,
		agents: [
			{ title: 'Measure the port', provider: 'Codex', state: MEASURING, current: true },
			{ title: 'Test it on macOS', provider: 'Claude Code', state: TESTING, unread: cue('passes') },
		],
	},
];

// Codex on the Linux server.
const MEASURE_ROWS: readonly TerminalRow[] = [
	...codexBlock(row`${dim('›')} Is the port as fast as the old build? Measure it here.`),
	BLANK,
	...during(cue('builds'), [
		row`${green('•')} ${bold('Ran')} cargo bench -p tolva-fetch`,
		textRow(dim('  └ request  41.6 µs   stream  119.0 µs')),
		BLANK,
	]),
	...during(cue('measured'), [
		row`${green('•')} ${bold('Ran')} git checkout main && cargo bench -p tolva-fetch`,
		textRow(dim('  └ request  52.3 µs   stream  131.8 µs')),
		BLANK,
	]),
	...during(cue('compared'), [
		row`• ${bold('The port is faster:')} requests by 20%, streams by 10%.`,
		BLANK,
	]),
	...during(cue('start', 'compared'), [
		row`${spinner('codex')} ${bold('Working')}${dim(' (')}${clock(counting('start', 'compared', 96, 22))}${dim(' • esc to interrupt)')}`,
		BLANK,
	]),
	...codexComposer('~/tolva'),
];

// Claude Code on the Mac.
const TEST_ROWS: readonly TerminalRow[] = [
	inputRow`${dim('❯')} Run the tests on this Mac and fix what fails.`,
	BLANK,
	...during(cue('measures'), [
		textRow('⏺ One of 412 tests fails: a path that ends in a slash.'),
		BLANK,
	]),
	...during(cue('tests', 'passes'), [row`${dim('⏺')} Editing ${bold('1')} file +6 -2…`, BLANK]),
	...during(cue('passes'), [
		textRow(dim('  Edited 1 file +6 -2, ran 2 commands')),
		BLANK,
		row`⏺ ${bold('All 412 tests pass on macOS.')}`,
		BLANK,
	]),
	...during(cue('start', 'passes'), [
		row`${spinner('claude')} ${toned('claude', 'Testing…')} ${dim('(')}${clock(counting('start', 'passes', 180, 41))}${dim(')')}`,
		BLANK,
	]),
];

/**
 * The desktop application down to its bottom edge, with machines saved to the Session: the Sidebar
 * lists the Workspaces on this computer and one on a Linux server alike, each marked with its machine,
 * and the server's Workspace, selected, shows a Tab with two Panels, one above the other: an Agent at
 * work on the server, and one on a Mac, whose mark follows its title. It is a picture labelled by
 * `label`.
 */
export function MachinesWindow({ label }: { label: string }): ReactElement {
	return (
		<Figure story={STORY}>
			<DesktopWindow
				label={label}
				size='band'
				sidebar={<DesktopSidebar project='tolva' workspaces={WORKSPACES} />}
			>
				<DesktopTabStrip tabs={[{ title: 'Measure the port', state: MEASURING }]} />
				<div className={styles['panels']}>
					<DesktopPanel title='Measure the port' state={MEASURING} focus rows={MEASURE_ROWS} />
					<DesktopPanel
						title='Test it on macOS'
						state={TESTING}
						machine={MAC_MINI}
						rows={TEST_ROWS}
						pinned={claudeComposer(
							[CLAUDE_INPUT],
							[
								...during(cue('start', 'passes'), [CLAUDE_WORKING]),
								...during(cue('passes'), [CLAUDE_READY]),
							],
						)}
					/>
				</div>
			</DesktopWindow>
		</Figure>
	);
}
