import type { ReactElement, ReactNode } from 'react';

import { WindowControls } from '../window-controls/WindowControls';
import styles from './TuiWindow.module.css';

/**
 * The Orchbee terminal interface in its dark theme, in the window of the host terminal that runs it, 820
 * by 500 pixels, as a current terminal app on a Mac draws it: the terminal's background runs up under
 * the title bar,
 * which shows the traffic lights at its start and the title centered; then the sidebar beside the main
 * area (`children`: a Tab strip and the terminal under it). It zooms to the width of its nearest
 * container. It is a picture, labelled by `label`.
 */
export function TuiWindow({
	label,
	sidebar,
	children,
}: {
	label: string;
	sidebar: ReactNode;
	children: ReactNode;
}): ReactElement {
	return (
		<div
			className={styles['window']}
			data-drawn-window=''
			data-theme='dark'
			role='img'
			aria-label={label}
		>
			<div className={styles['bar']}>
				<span className={styles['title']}>orchbee</span>
				<WindowControls />
			</div>
			<div className={styles['screen']}>
				<div className={styles['sidebar']}>{sidebar}</div>
				<div className={styles['main']}>{children}</div>
			</div>
		</div>
	);
}
