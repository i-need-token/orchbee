import type * as React from 'react';

import styles from './MachineAddProgress.module.css';

interface MachineAddProgressProps {
	/** What is going on, which names the bar. */
	readonly label: string;
	readonly progress: { readonly done: number; readonly total: number };
}

/** How far a copy or download of an add's install is, where both bytes are known. */
export function MachineAddProgress({ label, progress }: MachineAddProgressProps): React.ReactNode {
	return (
		<progress
			aria-label={label}
			className={styles['bar']}
			max={Math.max(progress.total, 1)}
			value={progress.done}
		/>
	);
}
