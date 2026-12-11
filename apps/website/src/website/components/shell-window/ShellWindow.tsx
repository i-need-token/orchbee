import type { ReactElement } from 'react';

import { TerminalText } from '../terminal-text/TerminalText';
import type { TerminalRow } from '../terminal-text/terminal-row';
import { WindowControls } from '../window-controls/WindowControls';
import styles from './ShellWindow.module.css';

/**
 * The sizes a drawn shell window comes in: `full`, 1180 by 640 pixels, and `strip`, a few rows high
 * at the same width.
 */
export type ShellWindowSize = 'full' | 'strip';

/**
 * A plain terminal app's window outside Orchbee with zsh in it, in its own colors, as a current
 * terminal app on a Mac draws it: the terminal's background runs up under the title bar, which shows
 * the traffic lights at its start and, centered, the `title` the shell gives it, the folder it works
 * in. It is where a person or an agent runs the `orchbee` command line. It zooms to the width of its
 * nearest container. It is a picture, labelled by `label`.
 */
export function ShellWindow({
	label,
	size,
	title,
	rows,
}: {
	label: string;
	size: ShellWindowSize;
	title?: string;
	rows: readonly TerminalRow[];
}): ReactElement {
	return (
		<div className={styles['window']} data-size={size} role='img' aria-label={label}>
			<div className={styles['bar']}>
				<span className={styles['title']}>{title}</span>
				<WindowControls />
			</div>
			<TerminalText rows={rows} host='console' />
		</div>
	);
}
