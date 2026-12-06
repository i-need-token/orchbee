import type { ReactNode } from 'react';

import type { DemoTour } from '../../DemoTour';

import styles from './DemoCursor.module.css';

export interface DemoCursorProps {
	readonly tour: DemoTour;
}

/**
 * The arrowhead the cursor draws, its tip at the origin: two straight sides and a base that curves
 * in toward the tip, in the units of a box 36 wide whose corner lies 6 up and left of the tip.
 */
const ARROW = 'M0 0L0.6 18Q3.4 7 13.8 11.6Z';
/** The strokes that round the ink's edges and, wider, draw the outline: each stands out half its width. */
const INK_STROKE = 3.6;
const OUTLINE_STROKE = 9.2;

/**
 * The tour's own cursor: a chunky arrowhead in the page's ink, with a thick light outline and a
 * small soft shadow, larger than a system's pointer and without its stem, so no visitor mistakes it
 * for theirs, which stays their own. Its tip is where it acts. The tour moves it, presses it and
 * lets it rest; a press leaves a ripple where it lands, and neither leaves the window.
 */
export function DemoCursor({ tour }: DemoCursorProps): ReactNode {
	return (
		<div aria-hidden='true' className={styles['layer']} ref={tour.attachCursor}>
			<span className={styles['ripple']} data-demo-cursor-ripple='' />
			<div className={styles['cursor']} data-demo-cursor=''>
				<div data-demo-cursor-drift=''>
					<div className={styles['body']} data-demo-cursor-body=''>
						<svg className={styles['arrow']} viewBox='-6 -6 36 36'>
							<path
								className={styles['outline']}
								d={ARROW}
								strokeLinejoin='round'
								strokeWidth={OUTLINE_STROKE}
							/>
							<path
								className={styles['ink']}
								d={ARROW}
								strokeLinejoin='round'
								strokeWidth={INK_STROKE}
							/>
						</svg>
					</div>
				</div>
			</div>
		</div>
	);
}
