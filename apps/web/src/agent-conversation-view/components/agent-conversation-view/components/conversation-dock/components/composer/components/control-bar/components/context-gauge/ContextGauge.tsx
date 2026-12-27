import type { ReactNode } from 'react';

import styles from './ContextGauge.module.css';

interface ContextGaugeProps {
	/** How much of the room is taken, from 0 to 1. */
	readonly share: number;
}

/**
 * A ring that fills from its top, clockwise, as a conversation takes the room it has until the Agent
 * compacts it.
 */
export function ContextGauge({ share }: ContextGaugeProps): ReactNode {
	return (
		<svg aria-hidden className={styles['root']} viewBox='0 0 16 16'>
			<circle className={styles['room']} cx='8' cy='8' r='6' />
			{share === 0 ? null : (
				<circle
					className={styles['taken']}
					cx='8'
					cy='8'
					pathLength='1'
					r='6'
					strokeDasharray={`${String(share)} 1`}
					transform='rotate(-90 8 8)'
				/>
			)}
		</svg>
	);
}
