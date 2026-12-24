import type { ReactElement } from 'react';

import { present, trackOf } from '../figure/figure-attributes';
import type { Flag } from '../figure/tellStory';
import styles from './WindowControls.module.css';

/**
 * The traffic lights a Mac draws at the start of a window's title bar, as every window the site
 * draws shows them, whatever system the visitor's is: 12 px across and 20 px apart, the first
 * centered 18 px in from the window's edge, as the demo's windows show them. They stand over the
 * top band of whatever positioned box holds them, as tall as the product's horizontal chrome, and
 * only draw. A window that is not in front (`front`) has them gray. `closePlace` names the first one for
 * a figure's pointer.
 */
export function WindowControls({
	front = true,
	closePlace,
}: {
	front?: Flag;
	closePlace?: string | undefined;
}): ReactElement {
	return (
		<span
			aria-hidden='true'
			className={styles['controls']}
			data-current={present(front)}
			data-currents={trackOf(front)}
		>
			<svg className={styles['lights']} viewBox='0 0 70 36'>
				<circle className={styles['close']} cx='18' cy='18' r='5.75' strokeWidth='0.5' />
				<circle className={styles['minimize']} cx='38' cy='18' r='5.75' strokeWidth='0.5' />
				<circle className={styles['zoom']} cx='58' cy='18' r='5.75' strokeWidth='0.5' />
			</svg>
			{closePlace === undefined ? null : (
				<span className={styles['closePlace']} data-place={closePlace} />
			)}
		</span>
	);
}
