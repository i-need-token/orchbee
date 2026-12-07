import { useOrchbeeIntl, websiteDemoMessages } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { DesktopPanel } from '../../../../../desktop-panel/DesktopPanel';
import { DesktopSearch, type DesktopSearchFile } from '../../../../../desktop-search/DesktopSearch';
import { DesktopTabStrip } from '../../../../../desktop-tab-strip/DesktopTabStrip';
import { DesktopWindow } from '../../../../../desktop-window/DesktopWindow';
import { blue, green, textRow } from '../../../../../terminal-text/terminal-row';
import type { TerminalThemeData } from '../../../../../terminal-text/terminalThemeData';
import styles from './SearchWindow.module.css';

// The port the demo above tells, when the sub-Agent porting ffi stops to ask the person: they are
// in the Build & test Tab and look the module up. Search finds that sub-Agent first, then the
// module's files in the port's worktree. The Agent's title and the Tab's name read as the demo
// writes them in the page language; file names and terminal contents are English in every one.

const MODULE = 'ffi';

// The files the module's name finds, as Search orders them; the last one matched only loosely.
const FILES: readonly DesktopSearchFile[] = [
	{ type: 'rust', name: 'ffi.rs', folder: 'crates/ffi/src', matched: 'name' },
	{ type: 'zig', name: 'ffi.zig', folder: 'src/ffi', matched: 'name' },
	{ type: 'rust', name: 'lib.rs', folder: 'crates/ffi/src', matched: 'folder' },
	{ type: 'config', name: 'Cargo.toml', folder: 'crates/ffi', matched: 'folder' },
	{ type: 'zig', name: 'buffer.zig', folder: 'src/buffer', matched: 'name' },
];

// The Build & test Tab as the demo shows it then: bacon building the release binary again from the
// crates the port last changed, over a shell that ran the suite on the Zig build, beside bacon
// running the suite on the last release binary, which passes.
const WORKTREE = '/Users/demo/code/tolva-worktrees/port-rust';
const PROMPT = '~/code/tolva-worktrees/port-rust';
const TESTS = '10864 tests: ';
const PASSED = '10864 passed';

const RELEASE_ROWS = ['dns', 'json', MODULE].map((crate) =>
	textRow(green('   Compiling'), ` tolva-${crate} v0.1.0 (${WORKTREE}/crates/${crate})`),
);

const SHELL_ROWS = [
	textRow(
		blue(PROMPT),
		' port/rust ❯ zig build -Doptimize=ReleaseFast && ./zig-out/bin/tolva test test/js',
	),
	textRow(TESTS, green(PASSED), ', 0 failed (7m 10s)'),
	textRow(blue(PROMPT), ' port/rust ❯'),
];

const SUITE_ROWS = [textRow(TESTS, green(PASSED), ', 0 failed (6m 47s)')];

/**
 * The desktop application with its Sidebar hidden, as it shows on a Mac, where Search stands open
 * over the Build & test Tab: the module's name typed, the sub-Agent that waits for the person as the
 * top hit, then the module's files. It lays out at the size its holder gives it, as the product
 * lays out in its window. The window takes the look `theme` carries.
 */
export function SearchWindow({
	label,
	theme,
}: {
	label: string;
	theme: TerminalThemeData;
}): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<DesktopWindow label={label} size='fill' theme={theme}>
			<DesktopTabStrip title={t(websiteDemoMessages.storyTabBuild)} sidebarHidden />
			<div className={styles['panels']}>
				<div className={styles['column']}>
					<DesktopPanel title='bacon release' focus rows={RELEASE_ROWS} />
					<DesktopPanel title={PROMPT} rows={SHELL_ROWS} />
				</div>
				<DesktopPanel title='bacon suite' rows={SUITE_ROWS} />
			</div>
			<DesktopSearch
				query={MODULE}
				agent={{
					state: 'attention',
					title: `OC | ${t(websiteDemoMessages.storySubTask, { module: MODULE })}`,
					cli: 'OpenCode',
					workspace: 'port/rust',
				}}
				files={FILES}
				others={{ workspaces: 0, actions: 0, settings: 0 }}
			/>
		</DesktopWindow>
	);
}
