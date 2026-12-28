import type { ReactElement, ReactNode } from 'react';

import { cueOf } from '../../../figure/figure-attributes';
import type { Cue } from '../../../figure/tellStory';
import styles from './ProcessLine.module.css';

/** One line of what an Agent does in a turn, small and close to the next: its `sign` in a column that all
 * of them share, then its words. A line without a sign starts where the answer does. It comes and goes at
 * once, as the product's do. */
export function ProcessLine({
	sign,
	cue,
	children,
}: {
	sign?: ReactNode;
	cue?: Cue | undefined;
	children: ReactNode;
}): ReactElement {
	return (
		<div className={styles['line']} data-cut='' data-cue={cueOf(cue)}>
			{sign === undefined ? null : <span className={styles['sign']}>{sign}</span>}
			{children}
		</div>
	);
}
