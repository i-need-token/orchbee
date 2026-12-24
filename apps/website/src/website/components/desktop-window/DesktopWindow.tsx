import type { ReactElement, ReactNode } from 'react';

import { WindowControls } from '../window-controls/WindowControls';
import styles from './DesktopWindow.module.css';

/**
 * The sizes a drawn desktop application comes in: `full`, 1180 by 640 pixels zoomed to the width of
 * its nearest container; `wide`, the same width and 500 pixels high, which zooms down to 0.86 at
 * most, so a narrower holder cuts it off instead of shrinking its text; `band`, the same width at
 * the height its holder gives it, for a picture that shows the window down to its bottom edge.
 */
type DesktopWindowSize = 'full' | 'wide' | 'band';

/**
 * The Orchbee desktop application in its window, as it shows on a Mac to every visitor: the
 * traffic lights over the start of its sidebar, then the main area (`children`: a Tab strip and the
 * Panels). Its colors are the product's own system colors in the light look its root scopes. It is a
 * picture, labelled by `label`.
 */
export function DesktopWindow({
	label,
	size,
	sidebar,
	children,
}: {
	label: string;
	size: DesktopWindowSize;
	sidebar: ReactNode;
	children: ReactNode;
}): ReactElement {
	return (
		<div
			className={styles['window']}
			data-size={size}
			data-theme='light'
			role='img'
			aria-label={label}
		>
			<div className={styles['sidebar']}>{sidebar}</div>
			<div className={styles['main']}>{children}</div>
			<WindowControls />
		</div>
	);
}
