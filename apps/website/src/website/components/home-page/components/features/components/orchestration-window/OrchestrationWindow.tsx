import type { ReactElement } from 'react';

import { DesktopPanel } from '../../../../../desktop-panel/DesktopPanel';
import { DesktopTabStrip } from '../../../../../desktop-tab-strip/DesktopTabStrip';
import { DesktopWindow } from '../../../../../desktop-window/DesktopWindow';
import {
	bold,
	dim,
	inputRow,
	row,
	textRow,
	type TerminalRow,
} from '../../../../../terminal-text/terminal-row';
import type { TerminalThemeData } from '../../../../../terminal-text/terminalThemeData';
import styles from './OrchestrationWindow.module.css';

// The port the demo above tells, at the moment its lead hands the parts out: Claude Code runs
// `orchbee agent start` through its shell tool once for each part, and the three leads start in
// Panels under its own. Terminal contents are English in every page language.

function bash(command: string): TerminalRow {
	return row`● ${bold('Bash')} ${dim(command)}`;
}

const LEAD_ROWS = [
	inputRow`${dim('>')} Port the runtime from Zig to Rust, one part per lead Agent`,
	textRow("● I'll split the modules three ways and give each part to a lead Agent."),
	bash('orchbee agent start opencode --split down -- "Port the modules in port/a.txt"'),
	bash(
		'orchbee agent start codex --split right --panel @panel:0x41 -- "Port the modules in port/b.txt"',
	),
	bash(
		'orchbee agent start antigravity --split right --panel @panel:0x4c -- "Port the modules in port/c.txt"',
	),
	textRow("● Three leads are porting. I'll wait for them in the background."),
];

// What a part's lead shows as it starts: the prompt it was given, then its first steps.
function partRows(file: string): TerminalRow[] {
	return [
		inputRow`${dim('›')} Port the modules in ${file}`,
		row`• ${bold('Read')} ${dim(file)}`,
		textRow('• One sub-Agent per module, each in a child terminal'),
	];
}

/**
 * The desktop application with Claude Code's Panel across the top of the Tab and, under it, the
 * Panels of the three leads it started, side by side: OpenCode, Codex and Antigravity CLI, each
 * at work on its part. The window takes the look `theme` carries.
 */
export function OrchestrationWindow({
	label,
	theme,
}: {
	label: string;
	theme: TerminalThemeData;
}): ReactElement {
	return (
		<DesktopWindow label={label} size='play' theme={theme}>
			<DesktopTabStrip title='Port' state='working' />
			<div className={styles['panels']}>
				<DesktopPanel title='Port the runtime to Rust' state='working' focus rows={LEAD_ROWS} />
				<div className={styles['parts']}>
					<DesktopPanel title='Port part A' state='working' rows={partRows('port/a.txt')} />
					<DesktopPanel title='Port part B' state='working' rows={partRows('port/b.txt')} />
					<DesktopPanel title='Port part C' state='working' rows={partRows('port/c.txt')} />
				</div>
			</div>
		</DesktopWindow>
	);
}
