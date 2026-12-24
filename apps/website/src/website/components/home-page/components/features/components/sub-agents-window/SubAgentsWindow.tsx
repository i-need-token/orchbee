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
import type { AgentState } from '../../../../../state-glyph/StateGlyph';
import {
	bold,
	dim,
	green,
	inputRow,
	red,
	row,
	textRow,
} from '../../../../../terminal-text/terminal-row';

// A runtime's port to Rust, once its three leads have handed out their modules: each lead started one
// sub-Agent for each module of its part, in a child terminal of its own Panel. Titles
// and terminal contents are the Agents' own words, English in every page language.

// Each part's modules, in the order its lead started their sub-Agents.
const PART_A =
	'http http2 fetch websocket net tls dns dgram url crypto zlib brotli ffi streams buffer events';
const PART_B =
	'js_parser transpiler sourcemap resolver module_loader bundler css json toml semver install lockfile test_runner sql sqlite shell';
const PART_C =
	'fs path glob watcher process child_process os timers workers napi inspector console encoding repl readline cli';

// The sub-Agents that have finished or wait for the person; the others are working.
const SETTLED: Readonly<Record<string, AgentState>> = {
	http: 'done',
	http2: 'attention',
	fetch: 'done',
	net: 'done',
	dns: 'done',
	dgram: 'done',
	url: 'done',
	buffer: 'done',
	events: 'done',
	path: 'done',
	glob: 'done',
	process: 'attention',
	os: 'done',
	console: 'done',
	encoding: 'done',
	sourcemap: 'done',
	css: 'done',
	json: 'done',
	toml: 'done',
	semver: 'done',
};

// The sub-Agent whose child terminal the window shows.
const SHOWN = 'fs';

// A part's sub-Agents, named as their lead named them; a sub-Agent that has stopped is unread.
function subAgents(modules: string, provider: string): DesktopSidebarSubAgent[] {
	return modules.split(' ').map((module) => {
		const state = SETTLED[module] ?? 'working';
		return {
			title: `Port ${module}`,
			provider,
			state,
			unread: state !== 'working',
			current: module === SHOWN,
		};
	});
}

const PART_C_SUB_AGENTS = subAgents(PART_C, 'Codex');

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
				state: 'working',
				unread: false,
				subAgents: subAgents(PART_A, 'OpenCode'),
			},
			{
				title: 'Port part B',
				provider: 'Antigravity CLI',
				state: 'working',
				unread: false,
				subAgents: subAgents(PART_B, 'Antigravity CLI'),
			},
			{
				title: 'Port part C',
				provider: 'Codex',
				state: 'working',
				unread: false,
				subAgents: PART_C_SUB_AGENTS,
				unfolded: true,
			},
		],
	},
];

// Codex at its part, starting a sub-Agent for each module through its shell tool.
const LEAD_ROWS = [
	inputRow`${dim('›')} Port the modules in port/c.txt`,
	textRow("• 16 modules. I'll start one agent for each, in a child terminal."),
	row`• ${bold('Ran')} ${dim('for m in $(cat port/c.txt); do orchbee agent start codex --child --task "Port src/$m to Rust; done when its existing tests pass"; done')}`,
];

// The sub-Agent porting fs, partway through.
const SHOWN_ROWS = [
	inputRow`${dim('›')} Port src/fs to Rust; done when its existing tests pass`,
	row`• ${bold('Read')} ${dim('src/fs/fs.zig, src/fs/stat.zig, src/fs/dir.zig')}`,
	row`• ${bold('Ran')} ${dim('cargo test -p tolva-fs')}`,
	textRow('  538 tests: 494 passed, 44 failed'),
	row`• ${bold('Edited')} ${dim('crates/fs/src/lib.rs')} ${green('+212')} ${red('-40')}`,
	row`• ${bold('Ran')} ${dim('cargo test -p tolva-fs')}`,
	textRow('  538 tests: 527 passed, 11 failed'),
	textRow('• 11 left, all in symlink handling. Fixing those next.'),
];

// Codex's sub-Agents on its Panel's bottom bar, with the drawer open on the one that ports fs. The
// sixteen items share the 860 px that + and ⌄ leave of the Panel's bar, about 51 px each.
const CHILD_TERMINALS: DesktopPanelChildTerminals = {
	terminals: PART_C_SUB_AGENTS.map(({ title, state, unread }) => ({ title, state, unread })),
	shown: PART_C_SUB_AGENTS.findIndex((sub) => sub.current === true),
	rows: SHOWN_ROWS,
	narrow: true,
};

/**
 * The desktop application down to its bottom edge, where Codex, the lead of one part of the port,
 * has started a sub-Agent for each of its modules: the Sidebar lists the sub-Agents under each
 * lead, folded under a line of their states, and under Codex unfolded, one level deeper; Codex's
 * Panel lists them on its bottom bar, with the drawer open on the one that ports fs.
 */
export function SubAgentsWindow({ label }: { label: string }): ReactElement {
	return (
		<DesktopWindow
			label={label}
			size='band'
			sidebar={<DesktopSidebar project='tolva' workspaces={WORKSPACES} />}
		>
			<DesktopTabStrip title='Port part C' state='attention' unread />
			<DesktopPanel
				title='Port part C'
				state='working'
				focus
				alone
				rows={LEAD_ROWS}
				childTerminals={CHILD_TERMINALS}
			/>
		</DesktopWindow>
	);
}
