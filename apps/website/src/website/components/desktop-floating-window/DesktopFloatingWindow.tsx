import type { ReactElement, ReactNode } from 'react';

import { cueOf } from '../figure/figure-attributes';
import type { Cue } from '../figure/tellStory';
import styles from './DesktopFloatingWindow.module.css';

/** The floating window of a Workspace, 24 pixels inside the main area, whose Panels it dims below the
 * Tab strip: a Tab strip of its own, then what its Tab shows (`children`). */
export function DesktopFloatingWindow({
	cue,
	children,
}: {
	cue: Cue;
	children: ReactNode;
}): ReactElement {
	return (
		<div className={styles['layer']} data-cue={cueOf(cue)}>
			<div className={styles['frame']}>{children}</div>
		</div>
	);
}
