import type { ReactNode } from 'react';

import type { DemoTour } from '../../DemoTour';

import styles from './DemoCursor.module.css';

export interface DemoCursorProps {
	readonly tour: DemoTour;
}

/**
 * The tour's own cursor: large, and in a shape no system's pointer takes, so no visitor mistakes it
 * for theirs, which stays their own. Its one sharp corner is where it acts. The tour moves it,
 * presses it and lets it rest; a press leaves a ripple where it lands, and neither leaves the
 * window.
 */
export function DemoCursor({ tour }: DemoCursorProps): ReactNode {
	return (
		<div aria-hidden='true' className={styles['layer']} ref={tour.attachCursor}>
			<span className={styles['ripple']} data-demo-cursor-ripple='' />
			<div className={styles['cursor']} data-demo-cursor=''>
				<div data-demo-cursor-drift=''>
					<div className={styles['body']} data-demo-cursor-body=''>
						<span className={styles['mark']} />
					</div>
				</div>
			</div>
		</div>
	);
}
