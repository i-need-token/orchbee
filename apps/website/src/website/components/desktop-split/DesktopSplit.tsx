import type { ReactElement, ReactNode } from 'react';

import { cueOf } from '../figure/figure-attributes';
import type { Cue } from '../figure/tellStory';
import styles from './DesktopSplit.module.css';

/** The Panels a Tab holds, each with an equal share of the sheet and a line of the product's divider
 * between them: side by side, or one over the other (`way: 'down'`). */
export function DesktopSplit({
	way = 'right',
	cue,
	children,
}: {
	way?: 'right' | 'down';
	cue?: Cue;
	children: ReactNode;
}): ReactElement {
	return (
		<div className={styles['split']} data-way={way} data-cue={cueOf(cue)}>
			{children}
		</div>
	);
}
