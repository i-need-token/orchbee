import type { ReactElement } from 'react';

import { DesktopArea } from '../../../../../desktop-area/DesktopArea';
import { DesktopPanel } from '../../../../../desktop-panel/DesktopPanel';
import type { ListedWorkspace } from '../../../../../desktop-project-list/DesktopProjectList';
import type { DesktopRailProject } from '../../../../../desktop-rail/DesktopRail';
import { DesktopSidebar } from '../../../../../desktop-sidebar/DesktopSidebar';
import { DesktopTabStrip } from '../../../../../desktop-tab-strip/DesktopTabStrip';
import { DesktopWindow } from '../../../../../desktop-window/DesktopWindow';
import type { AgentState } from '../../../../../state-glyph/StateGlyph';
import { codexBanner, codexComposer } from '../../../../../terminal-text/agent-rows';
import {
	BLANK,
	bold,
	codexBlock,
	dim,
	green,
	row,
	spinner,
	textRow,
	type TerminalRow,
} from '../../../../../terminal-text/terminal-row';

// A runtime's port to Rust: its lead started one sub-Agent for each of the 48 modules, each in a child
// terminal of its own. Titles and terminal contents are the Agents' own words, English in every page
// language.
const FOLDER = '~/code/tolva-worktrees/port-rust';
const TITLE = 'Port tolva to Rust';

const PROJECTS: readonly DesktopRailProject[] = [
	{ name: 'tolva', color: 'indigo', state: 'attention' },
	{ name: 'website', color: 'purple' },
];

// The modules in the order the lead started their sub-Agents: `+` marks a finished one, `?` the one
// that asks the person something.
const MODULES =
	'fs+ path+ glob+ url+ http? http2 fetch events+ buffer+ streams websocket net tls dns+ dgram+ crypto zlib+ brotli+ ffi js_parser transpiler sourcemap+ resolver module_loader bundler css json+ toml+ semver+ install lockfile+ test_runner sql sqlite shell watcher process child_process os+ timers+ workers napi inspector console+ encoding+ repl readline+ cli';

const STATES: Readonly<Record<string, AgentState>> = { '+': 'done', '?': 'attention' };

const SUB_AGENTS = MODULES.split(' ').map((module) => ({
	title: `Port ${module.replace(/[+?]$/, '')}`,
	state: STATES[module.slice(-1)] ?? ('working' as const),
}));

// How many of them the bottom bar shows at the width it has here; the product counts the rest.
const ON_BAR = 32;

const WORKSPACES: readonly ListedWorkspace[] = [
	{
		name: 'port-rust',
		color: 'indigo',
		branch: 'port/rust',
		selected: true,
		agents: [
			{
				title: TITLE,
				state: 'working',
				current: true,
				subAgents: SUB_AGENTS,
			},
		],
	},
	{
		name: 'docs',
		color: 'purple',
		branch: 'quick-start',
		agents: [{ title: 'Rewrite the quick start', state: 'working' }],
	},
	{
		name: 'releases',
		color: 'teal',
		branch: 'main',
		agents: [{ title: 'Draft the release notes', state: 'done' }],
	},
];

const LEAD_ROWS: readonly TerminalRow[] = [
	...codexBanner(FOLDER),
	...codexBlock(
		row`${dim('›')} Port the 48 modules in modules.txt to Rust. Use one agent for each.`,
	),
	BLANK,
	textRow("• 48 modules. I'll start one agent for each, in a terminal of its own."),
	BLANK,
	row`${green('•')} ${bold('Ran')} for m in $(cat modules.txt); do orchbee agent start codex --child \\`,
	row`${dim('  │ ')}--name $m --task "Port src/$m to Rust; done when its tests pass"; done`,
	BLANK,
	textRow('• 19 of 48 are done. http has a question for you, and 28 are at work.'),
	BLANK,
	row`${spinner('codex')} ${bold('Working')}${dim(' (12m 44s • esc to interrupt)')}`,
	BLANK,
	...codexComposer(FOLDER),
];

/**
 * The desktop application down to its bottom edge, where one Agent handed out the 48 modules of a port:
 * under its row the Sidebar shows the state of every sub-Agent, and its Panel's bottom bar has an item
 * for each. It is a picture labelled by `label`.
 */
export function SubAgentsWindow({ label }: { label: string }): ReactElement {
	return (
		<DesktopWindow
			label={label}
			size='band'
			projects={PROJECTS}
			chosen='tolva'
			sidebar={<DesktopSidebar projects={[{ name: 'tolva', workspaces: WORKSPACES }]} />}
		>
			<DesktopArea strip={<DesktopTabStrip tabs={[{ title: TITLE, state: 'attention' }]} />}>
				<DesktopPanel
					title={TITLE}
					state='working'
					focus
					rows={LEAD_ROWS}
					childTerminals={{
						states: SUB_AGENTS.slice(0, ON_BAR).map(({ state }) => state),
						more: SUB_AGENTS.length - ON_BAR,
					}}
				/>
			</DesktopArea>
		</DesktopWindow>
	);
}
