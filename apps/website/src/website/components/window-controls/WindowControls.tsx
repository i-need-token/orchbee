import type { ReactElement } from 'react';

import styles from './WindowControls.module.css';

/**
 * The traffic lights a Mac draws at the start of a window's title bar, as every window the site
 * draws shows them, whatever system the visitor's is: 12 px across and 20 px apart, the first
 * centered 18 px in from the window's edge, as the demo's windows show them. They stand over the
 * top band of whatever positioned box holds them, as tall as the product's horizontal chrome, and
 * only draw.
 */
export function WindowControls(): ReactElement {
	return (
		<span aria-hidden='true' className={styles['controls']}>
			<svg className={styles['lights']} viewBox='0 0 70 36'>
				<circle className={styles['close']} cx='18' cy='18' r='5.75' strokeWidth='0.5' />
				<circle className={styles['minimize']} cx='38' cy='18' r='5.75' strokeWidth='0.5' />
				<circle className={styles['zoom']} cx='58' cy='18' r='5.75' strokeWidth='0.5' />
			</svg>
		</span>
	);
}
