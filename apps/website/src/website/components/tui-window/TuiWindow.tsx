import type { ReactElement, ReactNode } from 'react';

import type { TerminalThemeData } from '../terminal-text/terminalThemeData';
import { WindowControls } from '../window-controls/WindowControls';
import styles from './TuiWindow.module.css';

/**
 * The sizes a drawn terminal interface comes in: `full` narrows to the mini and phone layouts;
 * `play`, the window of a PanelPlay, narrows to its phone layout; `duo`, a lower window for two
 * Panels without a sidebar, stands upright in a narrow fit.
 */
export type TuiWindowSize = 'full' | 'play' | 'duo';

/**
 * The Orchbee terminal interface in the window of the host terminal that runs it, as a current
 * terminal app on a Mac draws it: the terminal's background runs up under the title bar, which
 * shows the traffic lights at its start and the title centered; then the optional sidebar beside
 * the main area (`children`: a Tab strip and the Panels). Place
 * it in a WindowFit. It is a picture, labelled by `label`. `theme` gives it a terminal theme of its
 * own: its root takes the theme's polarity and carries the theme as page data, whose colors a script
 * applies (applyTerminalTheme).
 */
export function TuiWindow({
	label,
	size,
	sidebar,
	theme,
	children,
}: {
	label: string;
	size: TuiWindowSize;
	sidebar?: ReactNode;
	theme?: TerminalThemeData;
	children: ReactNode;
}): ReactElement {
	return (
		<div
			className={styles['window']}
			data-size={size}
			data-theme={theme?.polarity}
			data-terminal-theme={theme?.polarity}
			data-terminal-colors={theme?.colors}
			role='img'
			aria-label={label}
		>
			<div className={styles['bar']}>
				<span className={styles['title']}>orchbee</span>
				<WindowControls />
			</div>
			<div className={sidebar === undefined ? styles['screen'] : styles['screenWithSidebar']}>
				{sidebar === undefined ? null : <div className={styles['sidebar']}>{sidebar}</div>}
				<div className={styles['main']}>{children}</div>
			</div>
		</div>
	);
}
