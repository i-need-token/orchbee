import type { ReactElement, ReactNode } from 'react';

import { cueOf } from '../figure/figure-attributes';
import type { Cue } from '../figure/tellStory';
import { WindowControls } from '../window-controls/WindowControls';
import styles from './TuiWindow.module.css';

/**
 * The Orchbee terminal interface in the window of the host terminal that runs it, 820 by 500 pixels,
 * as a current terminal app on a Mac draws it: the terminal's background runs up under the title bar,
 * which shows the traffic lights at its start and the title centered; then the sidebar beside the main
 * area (`children`: a Tab strip and the terminal under it). `shell` is the shell the person starts it
 * from, which shows before the interface does (`opens`). It zooms to the width of its nearest
 * container. It is a picture, labelled by `label`.
 */
export function TuiWindow({
	label,
	sidebar,
	shell,
	children,
}: {
	label: string;
	sidebar: ReactNode;
	shell?: {
		readonly title: string;
		readonly screen: ReactNode;
		readonly shows: Cue;
		readonly opens: Cue;
	};
	children: ReactNode;
}): ReactElement {
	return (
		<div
			className={styles['window']}
			data-drawn-window=''
			data-theme='light'
			role='img'
			aria-label={label}
		>
			<div className={styles['bar']}>
				{shell === undefined ? null : (
					<span className={styles['title']} data-cut='' data-cue={cueOf(shell.shows)}>
						{shell.title}
					</span>
				)}
				<span className={styles['title']} data-cut='' data-cue={cueOf(shell?.opens)}>
					orchbee
				</span>
				<WindowControls />
			</div>
			{shell === undefined ? null : (
				<div className={styles['shell']} data-cut='' data-cue={cueOf(shell.shows)}>
					{shell.screen}
				</div>
			)}
			<div className={styles['screen']} data-cut='' data-cue={cueOf(shell?.opens)}>
				<div className={styles['sidebar']}>{sidebar}</div>
				<div className={styles['main']}>{children}</div>
			</div>
		</div>
	);
}
