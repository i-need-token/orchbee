import type { ReactNode } from 'react';

import styles from './DemoWindowControls.module.css';

/**
 * The controls a Mac draws over the top band of a window of the simulated machine, which shows as a
 * Mac's to every visitor, as a focused window shows them: the traffic lights at its start, 12 px
 * across and 20 px apart, the first centered 18 px in from the corner. They only draw: the window
 * takes no pointer.
 */
export function DemoWindowControls(): ReactNode {
	return (
		<div aria-hidden='true' className={styles['controls']}>
			<svg className={styles['lights']} viewBox='0 0 70 36'>
				<circle className={styles['close']} cx='18' cy='18' r='5.75' strokeWidth='0.5' />
				<circle className={styles['minimize']} cx='38' cy='18' r='5.75' strokeWidth='0.5' />
				<circle className={styles['zoom']} cx='58' cy='18' r='5.75' strokeWidth='0.5' />
			</svg>
		</div>
	);
}
