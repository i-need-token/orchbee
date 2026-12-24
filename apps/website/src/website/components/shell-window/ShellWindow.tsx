import type { ReactElement } from 'react';

import type { Flag } from '../figure/tellStory';
import { TerminalText } from '../terminal-text/TerminalText';
import type { TerminalRow } from '../terminal-text/terminal-row';
import { WindowControls } from '../window-controls/WindowControls';
import styles from './ShellWindow.module.css';

/**
 * A plain terminal app's window outside Orchbee, as a person tiles many of them, 356 by 200 pixels: the
 * terminal's background runs up under the title bar, which shows the traffic lights at its start and,
 * centered, the `title` such an app gives it. The lights are gray while the window is not in front
 * (`front`).
 */
export function ShellWindow({
	title,
	rows,
	front = true,
}: {
	title: string;
	rows: readonly TerminalRow[];
	front?: Flag;
}): ReactElement {
	return (
		<div className={styles['window']} data-theme='light'>
			<div className={styles['bar']}>
				<span className={styles['title']}>{title}</span>
				<WindowControls front={front} />
			</div>
			<TerminalText rows={rows} host='console' />
		</div>
	);
}
