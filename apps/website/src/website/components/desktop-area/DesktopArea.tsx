import type { ReactElement, ReactNode } from 'react';

import { DesktopSheet } from '../desktop-sheet/DesktopSheet';
import { cueOf } from '../figure/figure-attributes';
import type { Cue } from '../figure/tellStory';
import styles from './DesktopArea.module.css';

/**
 * An Area of the desktop application: its row of Tabs (`strip`) on the window's ground, and what the
 * active Tab shows (`children`) on a sheet set into it. A window's main area holds one or several.
 */
export function DesktopArea({
	strip,
	cue,
	children,
}: {
	strip: ReactNode;
	cue?: Cue;
	children: ReactNode;
}): ReactElement {
	return (
		<div className={styles['area']} data-cut='' data-cue={cueOf(cue)}>
			{strip}
			<div className={styles['content']}>
				<DesktopSheet>{children}</DesktopSheet>
			</div>
		</div>
	);
}
