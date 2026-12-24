import type { ReactElement } from 'react';

import {
	DesktopPanel,
	type DesktopPanelChildTerminals,
} from '../../../../../desktop-panel/DesktopPanel';
import {
	DesktopSidebar,
	type DesktopSidebarSubAgent,
	type DesktopSidebarWorkspace,
} from '../../../../../desktop-sidebar/DesktopSidebar';
import { DesktopTabStrip } from '../../../../../desktop-tab-strip/DesktopTabStrip';
import { DesktopWindow } from '../../../../../desktop-window/DesktopWindow';
import { Figure } from '../../../../../figure/Figure';
import { tellStory, type Cue } from '../../../../../figure/tellStory';
import { Pointer } from '../../../../../pointer/Pointer';
import { codexBanner, codexComposer } from '../../../../../terminal-text/agent-rows';
import {
	BLANK,
	bold,
	clock,
	codexBlock,
	cyan,
	dim,
	during,
	green,
	red,
	row,
	spinner,
	textRow,
	type TerminalRow,
} from '../../../../../terminal-text/terminal-row';

// A runtime's port to Rust, handed out by its three leads: each starts one sub-Agent for each module of
// its part, in a child terminal of its own Panel. The person looks in on one of them while all of them
// work, and goes back to its lead. Titles and terminal contents are the Agents' own words, English in
// every page language.
const FOLDER = '~/code/tolva-worktrees/port-rust';

/** The story of the 48 sub-Agents. */
const STORY = tellStory(
	{
		reads: 700,
		runs: 900,
		starts: 500,
		goes: 1300,
		press: 850,
		opens: 100,
		explored: 500,
		tested: 700,
		edited: 900,
		testedAgain: 900,
		editedAgain: 900,
		passes: 900,
		finished: 500,
		leaves: 1100,
		pressClose: 850,
		closed: 100,
		all: 900,
	},
	{ still: 'testedAgain', rest: 2800 },
);
const { at, cue, clock: counting, run, track } = STORY;

// Each part's modules, in the order its lead starts their sub-Agents.
const PART_A =
	'http http2 fetch websocket net tls dns dgram url crypto zlib brotli ffi streams buffer events';
const PART_B =
	'js_parser transpiler sourcemap resolver module_loader bundler css json toml semver install lockfile test_runner sql sqlite shell';
const PART_C =
	'fs path glob watcher process child_process os timers workers napi inspector console encoding repl readline cli';

// The sub-Agent whose child terminal the person opens, the first of its part.
const LOOKED_AT = 'fs';

// The order in which the sub-Agents of the third part finish. A folded lead lists its finished ones
// first, so those of the other two finish in the order they started.
const PART_C_ORDER = [16, 2, 5, 9, 1, 12, 4, 7, 14, 10, 3, 13, 6, 11, 8, 15];

// How much later than evenly each of them finishes, in milliseconds.
const UNEVEN = [0, 160, 40, 220, 90, 10, 200, 60];

/** A part's sub-Agents, named as their lead named them: they start one right after the other, and each
 * is unread once it has finished. */
function subAgents(
	modules: string,
	provider: string,
	first: number,
	order?: readonly number[],
): DesktopSidebarSubAgent[] {
	const names = modules.split(' ');
	const cues = run(['starts', first], 45, names.length);
	return names.map((module, index) => {
		const place = (order?.[index] ?? index + 1) - 1;
		const done = [
			'opens',
			300 + first * 2 + place * 380 + (UNEVEN[place % UNEVEN.length] ?? 0),
		] as const;
		const shared = {
			title: `Port ${module}`,
			provider,
			...(cues[index] && { cue: cues[index] }),
		};
		return module === LOOKED_AT
			? {
					...shared,
					state: track('working', ['finished', 'done']),
					current: track('off', ['opens', 'on'], ['closed', 'off']),
				}
			: { ...shared, state: track('working', [done, 'done']), unread: cue(done) };
	});
}

const PART_C_SUB_AGENTS = subAgents(PART_C, 'Codex', 0, PART_C_ORDER);

const WORKSPACES: readonly DesktopSidebarWorkspace[] = [
	{
		name: 'port-rust',
		branch: 'port/rust',
		selected: true,
		ahead: 3,
		agents: [
			{
				title: 'Port part A',
				provider: 'OpenCode',
				state: track('working', [['closed', 300], 'done']),
				unread: cue(['closed', 300]),
				subAgents: subAgents(PART_A, 'OpenCode', 60),
			},
			{
				title: 'Port part B',
				provider: 'Antigravity CLI',
				state: track('working', [['closed', 600], 'done']),
				unread: cue(['closed', 600]),
				subAgents: subAgents(PART_B, 'Antigravity CLI', 120),
			},
			{
				title: 'Port part C',
				provider: 'Codex',
				state: track('working', ['all', 'done']),
				current: track('on', ['opens', 'off'], ['closed', 'on']),
				subAgents: PART_C_SUB_AGENTS,
				unfolded: true,
			},
		],
	},
];

/** The line Codex shows while it works, with how long it has. */
function working(from: Cue, seconds: number, start: number): TerminalRow[] {
	return during(from, [
		row`${spinner('codex')} ${bold('Working')}${dim(' (')}${clock(counting('start', 'all', seconds, start))}${dim(' • esc to interrupt)')}`,
		BLANK,
	]);
}

// Codex at its part, starting a sub-Agent for each module through its shell tool.
const LEAD_ROWS: readonly TerminalRow[] = [
	...codexBanner(FOLDER),
	...codexBlock(
		row`${dim('›')} Port the 16 modules in port/c.txt to Rust. Use one agent for each.`,
	),
	BLANK,
	...during(cue('reads'), [
		textRow("• 16 modules. I'll start one agent for each, in a child terminal of its own."),
		BLANK,
	]),
	...during(cue('runs'), [
		row`${green('•')} ${bold('Ran')} for m in $(cat port/c.txt); do orchbee agent start codex --child \\`,
		row`${dim('  │ ')}--name $m --task "Port src/$m to Rust; done when its tests pass"; done`,
		BLANK,
	]),
	...during(cue('starts', 'all'), [
		row`${spinner('codex')} ${bold('Running')} orchbee agent wait $(cat port/c.txt)`,
		BLANK,
	]),
	...during(cue('all'), [
		row`${green('•')} ${bold('Ran')} orchbee agent wait $(cat port/c.txt)`,
		BLANK,
	]),
	...working(cue('start', 'all'), 2280, 8),
	...during(cue('all'), [row`• ${bold('All 16 modules are in Rust.')} 9,204 tests pass.`, BLANK]),
	...codexComposer(FOLDER),
];

// The sub-Agent that ports fs, at work until its tests pass.
const TESTS = 'cargo test -p tolva-fs';
const LOOKED_AT_ROWS: readonly TerminalRow[] = [
	...codexBanner(FOLDER),
	...codexBlock(row`${dim('›')} Port src/fs to Rust; done when its tests pass`),
	BLANK,
	...during(cue('explored'), [
		row`${green('•')} ${bold('Explored')}`,
		row`${dim('  └ ')}${cyan('Read')} fs.zig, stat.zig, dir.zig`,
		BLANK,
	]),
	...during(cue('tested'), [
		row`${green('•')} ${bold('Ran')} ${TESTS}`,
		textRow(dim('  └ 538 tests: 494 passed, 44 failed')),
		BLANK,
	]),
	...during(cue('edited'), [
		row`${green('•')} ${bold('Edited')} crates/fs/src/lib.rs (${green('+212')} ${red('-40')})`,
		BLANK,
	]),
	...during(cue('testedAgain'), [
		row`${green('•')} ${bold('Ran')} ${TESTS}`,
		textRow(dim('  └ 538 tests: 527 passed, 11 failed')),
		BLANK,
	]),
	...during(cue('editedAgain'), [
		row`${green('•')} ${bold('Edited')} crates/fs/src/symlink.rs (${green('+64')} ${red('-12')})`,
		BLANK,
	]),
	...during(cue('passes'), [
		row`${green('•')} ${bold('Ran')} ${TESTS}`,
		textRow(dim('  └ 538 tests: 538 passed')),
		BLANK,
	]),
	...during(cue('finished'), [row`• ${bold('src/fs is in Rust.')} All 538 tests pass.`, BLANK]),
	...during(cue('start', 'finished'), [
		row`${spinner('codex')} ${bold('Working')}${dim(' (')}${clock(counting('opens', 'finished', 840, 260))}${dim(' • esc to interrupt)')}`,
		BLANK,
	]),
	...codexComposer(FOLDER),
];

// Codex's sub-Agents on its Panel's bottom bar, and the drawer the person opens on the one that ports
// fs. The sixteen items share the 860 px that + and ⌄ leave of the Panel's bar, about 51 px each.
const CHILD_TERMINALS: DesktopPanelChildTerminals = {
	terminals: PART_C_SUB_AGENTS.map(({ title, state, unread, cue: starts }, index) => ({
		title,
		state,
		unread,
		cue: starts,
		place: index === 0 ? 'child-fs' : undefined,
	})),
	shown: 0,
	open: track('off', ['opens', 'on'], ['closed', 'off']),
	rows: LOOKED_AT_ROWS,
	narrow: true,
	closePlace: 'close-fs',
};

/**
 * The desktop application down to its bottom edge, where three leads hand out the modules of a port:
 * the Sidebar lists the sub-Agents under each lead, folded under a line of their states, and under
 * Codex unfolded, one level deeper. They turn green one by one, and the person opens the drawer on one
 * of them meanwhile. It is a picture labelled by `label`.
 */
export function SubAgentsWindow({ label }: { label: string }): ReactElement {
	return (
		<Figure story={STORY}>
			<DesktopWindow
				label={label}
				size='band'
				sidebar={<DesktopSidebar project='tolva' workspaces={WORKSPACES} />}
				pointer={
					<Pointer
						places={track(
							'away',
							[['goes', -400], 'rest'],
							['goes', 'child-fs'],
							[['opens', 500], 'rest'],
							['leaves', 'close-fs'],
							[['closed', 500], 'away'],
						)}
						presses={[at('press'), at('pressClose')]}
					/>
				}
			>
				<DesktopTabStrip
					tabs={[
						{
							title: 'Port part C',
							state: track('working', [['opens', 700], 'done']),
						},
					]}
				/>
				<DesktopPanel
					title='Port part C'
					state='working'
					focus
					alone
					rows={LEAD_ROWS}
					childTerminals={CHILD_TERMINALS}
				/>
			</DesktopWindow>
		</Figure>
	);
}
