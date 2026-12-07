import type { ReactElement } from 'react';

import { DesktopPanel } from '../../../../../desktop-panel/DesktopPanel';
import {
	DesktopSidebar,
	type DesktopSidebarWorkspace,
} from '../../../../../desktop-sidebar/DesktopSidebar';
import { DesktopTabStrip } from '../../../../../desktop-tab-strip/DesktopTabStrip';
import { DesktopWindow } from '../../../../../desktop-window/DesktopWindow';
import type { Machine } from '../../../../../machine-mark/MachineMark';
import { green, textRow } from '../../../../../terminal-text/terminal-row';
import type { TerminalThemeData } from '../../../../../terminal-text/terminalThemeData';
import styles from './MachinesWindow.module.css';

// The port the demo above tells, with two more computers saved to its Session: a Linux server that
// runs the benchmarks and a Mac that runs the tests. Names and terminal contents are English in
// every page language.
const LOCAL: Machine = { name: 'local' };
const BUILD_BOX: Machine = { name: 'build-box', color: 'violet' };
const MAC_MINI: Machine = { name: 'mac-mini', color: 'teal' };

const WORKSPACES: readonly DesktopSidebarWorkspace[] = [
	{
		name: 'tolva',
		branch: 'main',
		machine: LOCAL,
		agents: [
			{
				title: 'Port the runtime to Rust',
				provider: 'Claude Code',
				state: 'working',
				unread: false,
			},
		],
	},
	{
		name: 'port-rust',
		branch: 'port/rust',
		ahead: 3,
		machine: LOCAL,
		agents: [
			{ title: 'Port part A', provider: 'OpenCode', state: 'working', unread: false },
			{ title: 'Port part B', provider: 'Codex', state: 'attention', unread: true },
			{ title: 'Port part C', provider: 'Antigravity CLI', state: 'done', unread: true },
		],
	},
	{ name: 'tolva', branch: 'main', selected: true, machine: BUILD_BOX, agents: [] },
];

// The benchmarks on the Linux server, in its shell's own prompt.
const BUILD_BOX_ROWS = [
	textRow('dev@build-box:~/tolva$ cargo bench -p tolva-fetch'),
	textRow(green('   Compiling'), ' tolva-fetch v0.4.0 (/home/dev/tolva/crates/fetch)'),
	textRow(green('     Running'), ' benches/fetch.rs'),
	textRow('fetch/request    time:   [41.2 µs 41.6 µs 42.1 µs]'),
	textRow('fetch/stream     time:   [118.4 µs 119.0 µs 119.7 µs]'),
];

// The tests on the Mac.
const MAC_MINI_ROWS = [
	textRow('dev@mac-mini tolva % cargo test --release -p tolva-http'),
	textRow(green('   Compiling'), ' tolva-http v0.4.0 (/Users/dev/tolva/crates/http)'),
	textRow(green('    Finished'), ' `release` profile [optimized] target(s) in 41.07s'),
	textRow(green('     Running'), ' unittests src/lib.rs'),
	textRow('test result: ', green('ok'), '. 412 passed; 0 failed; 0 ignored'),
	textRow('dev@mac-mini tolva % '),
];

/**
 * The desktop application down to its bottom edge, with machines saved to the Session: the Sidebar
 * lists the Workspaces on this computer and one on a Linux server alike, each marked with its
 * machine, and the server's Workspace, selected, shows a Tab with two Panels, one above the other:
 * bash on the server, and zsh on a Mac, whose mark follows its title. The window takes the look
 * `theme` carries.
 */
export function MachinesWindow({
	label,
	theme,
}: {
	label: string;
	theme: TerminalThemeData;
}): ReactElement {
	return (
		<DesktopWindow
			label={label}
			size='band'
			theme={theme}
			sidebar={<DesktopSidebar project='tolva' workspaces={WORKSPACES} />}
		>
			<DesktopTabStrip title='Bench' />
			<div className={styles['panels']}>
				<DesktopPanel title='bash' rows={BUILD_BOX_ROWS} />
				<DesktopPanel title='zsh' machine={MAC_MINI} focus rows={MAC_MINI_ROWS} />
			</div>
		</DesktopWindow>
	);
}
