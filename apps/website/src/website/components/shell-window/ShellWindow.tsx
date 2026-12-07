import type { ReactElement } from 'react';

import { TerminalText } from '../terminal-text/TerminalText';
import type { TerminalRow } from '../terminal-text/terminal-row';
import { WindowControls } from '../window-controls/WindowControls';
import styles from './ShellWindow.module.css';

/**
 * The sizes a drawn shell window comes in: `full` narrows to the mini and phone layouts; `strip`,
 * a few rows high, narrows to a narrower strip.
 */
export type ShellWindowSize = 'full' | 'strip';

/**
 * A plain terminal app's window outside Orchbee with zsh in it, in its own colors, as a current
 * terminal app on a Mac draws it: the terminal's background runs up under the title bar, which shows
 * the traffic lights at its start and, centered, the `title` the shell gives it, the folder it works
 * in. It is where a person or an agent runs the `orchbee` command line. Place it in a WindowFit. It
 * is a picture, labelled by `label`; `bind` names the scene rows script writes into it.
 */
export function ShellWindow({
	label,
	size,
	title,
	rows,
	bind,
}: {
	label: string;
	size: ShellWindowSize;
	title?: string;
	rows: readonly TerminalRow[];
	bind?: string;
}): ReactElement {
	return (
		<div className={styles['window']} data-size={size} role='img' aria-label={label}>
			<div className={styles['bar']}>
				<span className={styles['title']}>{title}</span>
				<WindowControls />
			</div>
			<TerminalText rows={rows} host='console' bind={bind} />
		</div>
	);
}
