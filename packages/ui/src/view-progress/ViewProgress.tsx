import { useEffect, useState, type ReactNode } from 'react';

import styles from './ViewProgress.module.css';

/** How long a view that shows what it had may read it again before it says so. */
const LATE_MILLISECONDS = 1000;

interface ViewProgressProps {
	/** The bar's accessible name: what the view is busy with. */
	readonly label: string;
	/** Whether nobody asked for the work and the view has something to show, so a short one stays unsaid. */
	readonly late?: boolean;
}

/**
 * VS Code's view progress bar: a 2px line at the top of the positioned box it is placed in, whose
 * short bit runs across while the view is busy. It lies over the content, so nothing moves for it.
 */
export function ViewProgress({ label, late = false }: ViewProgressProps): ReactNode {
	const [waited, setWaited] = useState(false);
	useEffect(() => {
		if (!late) return undefined;
		const timer = setTimeout(() => setWaited(true), LATE_MILLISECONDS);
		return () => {
			clearTimeout(timer);
			setWaited(false);
		};
	}, [late]);
	if (late && !waited) return null;
	return (
		<div aria-label={label} className={styles['root']} role='progressbar'>
			<span className={styles['bit']} />
		</div>
	);
}
