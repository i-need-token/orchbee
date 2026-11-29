import type { ReactNode } from 'react';

import styles from './ViewProgress.module.css';

interface ViewProgressProps {
	/** The bar's accessible name: what the view is busy with. */
	readonly label: string;
}

/**
 * VS Code's view progress bar: a 2px line at the top of the positioned box it is placed in, whose
 * short bit runs across while the view is busy. It lies over the content, so nothing moves for it.
 */
export function ViewProgress({ label }: ViewProgressProps): ReactNode {
	return (
		<div aria-label={label} className={styles['root']} role='progressbar'>
			<span className={styles['bit']} />
		</div>
	);
}
