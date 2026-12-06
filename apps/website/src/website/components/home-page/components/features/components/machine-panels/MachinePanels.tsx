import type { ReactElement } from 'react';

import { DesktopPanel } from '../../../../../desktop-panel/DesktopPanel';
import { green, textRow } from '../../../../../terminal-text/terminal-row';
import type { TerminalThemeData } from '../../../../../terminal-text/terminalThemeData';
import styles from './MachinePanels.module.css';

// What runs on each computer: the tests on a Mac, the benchmarks on a Linux server, in each shell's
// own prompt. Terminal contents are English in every page language.
const MAC_ROWS = [
	textRow('dev@mac-mini tolva % cargo test --release -p tolva-http'),
	textRow(green('   Compiling'), ' tolva-http v0.4.0 (/Users/dev/tolva/crates/http)'),
	textRow(green('    Finished'), ' `release` profile [optimized] target(s) in 41.07s'),
	textRow(green('     Running'), ' unittests src/lib.rs'),
	textRow('test result: ', green('ok'), '. 412 passed; 0 failed; 0 ignored'),
	textRow('dev@mac-mini tolva % '),
];
const LINUX_ROWS = [
	textRow('dev@build-box:~/tolva$ cargo bench -p tolva-fetch'),
	textRow(green('   Compiling'), ' tolva-fetch v0.4.0 (/home/dev/tolva/crates/fetch)'),
	textRow(green('     Running'), ' benches/fetch.rs'),
	textRow('fetch/request    time:   [41.2 µs 41.6 µs 42.1 µs]'),
	textRow('fetch/stream     time:   [118.4 µs 119.0 µs 119.7 µs]'),
];

/**
 * Two Panels of the desktop application, one above the other, whose terminals run on other
 * computers: zsh on a Mac and bash on a Linux server, each title followed by `@` and its machine's
 * name in the machine's color. It is the product's light look, with the terminal theme `theme`
 * carries, and a picture labelled by `label`.
 */
export function MachinePanels({
	label,
	theme,
}: {
	label: string;
	theme: TerminalThemeData;
}): ReactElement {
	return (
		<div
			className={styles['panels']}
			data-theme={theme.polarity}
			data-terminal-theme={theme.polarity}
			data-terminal-colors={theme.colors}
			role='img'
			aria-label={label}
		>
			<DesktopPanel
				title='zsh'
				machine={{ name: 'mac-mini', color: 'teal' }}
				focus
				rows={MAC_ROWS}
			/>
			<DesktopPanel
				title='bash'
				machine={{ name: 'build-box', color: 'violet' }}
				rows={LINUX_ROWS}
			/>
		</div>
	);
}
