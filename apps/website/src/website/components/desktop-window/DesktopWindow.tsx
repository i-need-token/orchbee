import type { ReactElement, ReactNode } from 'react';

import type { TerminalThemeData } from '../terminal-text/terminalThemeData';
import { WindowControls } from '../window-controls/WindowControls';
import styles from './DesktopWindow.module.css';

/**
 * The sizes a drawn desktop application comes in: `full` narrows to the mini and phone layouts;
 * `play`, the window of a PanelPlay, narrows to its phone layout; `band` keeps the full width at
 * the height its holder gives it and never narrows, for a picture that shows the window down to its
 * bottom edge; `fill` takes its holder's whole width and height at scale 1, for a window that lays
 * out at whatever size its holder leaves it, as the product lays out at its window's.
 */
export type DesktopWindowSize = 'full' | 'play' | 'band' | 'fill';

/**
 * The Orchbee desktop application in its window, as it shows on a Mac to every visitor: the
 * traffic lights over its start, then the optional sidebar beside the main area (`children`: a Tab
 * strip and the Panels). Where no sidebar shows beside the Tab strip, the strip starts as the
 * product's does while the Sidebar is hidden. Its colors are the product's own system colors, and its
 * root scopes the product's appearance: it is dark, and `data-theme='light'` set on it gives the
 * product's light look. Place it in a WindowFit. It is a picture, labelled by `label`. `theme`
 * gives it a look of its own: its root takes the theme's polarity and carries the theme as page
 * data, whose terminal colors a script applies (applyTerminalTheme).
 */
export function DesktopWindow({
	label,
	size,
	sidebar,
	theme,
	children,
}: {
	label: string;
	size: DesktopWindowSize;
	sidebar?: ReactNode;
	theme?: TerminalThemeData;
	children: ReactNode;
}): ReactElement {
	return (
		<div
			className={sidebar === undefined ? styles['window'] : styles['windowWithSidebar']}
			data-size={size}
			data-theme={theme?.polarity ?? 'dark'}
			data-terminal-theme={theme?.polarity}
			data-terminal-colors={theme?.colors}
			role='img'
			aria-label={label}
		>
			{sidebar === undefined ? null : <div className={styles['sidebar']}>{sidebar}</div>}
			<div className={styles['main']}>{children}</div>
			<WindowControls />
		</div>
	);
}
