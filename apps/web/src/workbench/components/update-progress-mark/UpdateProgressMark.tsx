import { ProductIcon } from '@orchbee/ui/components';
import type * as React from 'react';

import styles from './UpdateProgressMark.module.css';

/**
 * That an update goes on, in the place of what started it: the product's loading sign, or its circle
 * filled from the top by the whole `percent` of a download that has arrived.
 */
export function UpdateProgressMark({
	percent,
}: {
	readonly percent: number | null;
}): React.ReactNode {
	return percent === null ? (
		<span className={styles['spinner']}>
			<ProductIcon name='loading' size='menu-leading' />
		</span>
	) : (
		<svg aria-hidden='true' className={styles['ring']} viewBox='0 0 16 16'>
			<circle className={styles['track']} cx={8} cy={8} r={5.75} />
			<circle
				className={styles['arrived']}
				cx={8}
				cy={8}
				pathLength={100}
				r={5.75}
				strokeDasharray={`${percent} 100`}
			/>
		</svg>
	);
}
