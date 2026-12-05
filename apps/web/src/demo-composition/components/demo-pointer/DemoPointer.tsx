import type { ReactNode } from 'react';

import type { DemoTour } from '../../DemoTour';

import styles from './DemoPointer.module.css';

export interface DemoPointerProps {
	readonly tour: DemoTour;
}

/** The tour's drawn pointer, which the tour moves and clicks with; a person's own stays theirs. */
export function DemoPointer({ tour }: DemoPointerProps): ReactNode {
	return (
		<div aria-hidden='true' className={styles['root']} ref={tour.attachPointer}>
			<span className={styles['ring']} data-demo-pointer-ring='' />
			<svg className={styles['arrow']} viewBox='0 0 20 20'>
				<path d='M3 2v14.6l3.9-3.7 2.6 5.6 2.6-1.2-2.6-5.5h5.3z' />
			</svg>
		</div>
	);
}
