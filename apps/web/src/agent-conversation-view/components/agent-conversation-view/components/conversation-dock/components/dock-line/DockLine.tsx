import type { ReactNode } from 'react';

import styles from './DockLine.module.css';

interface DockLineProps {
	/** What the person can do about it, as small buttons. */
	readonly actions: ReactNode;
	readonly children: ReactNode;
}

/** One line above the input box that says something of the conversation, and what to do about it. */
export function DockLine({ actions, children }: DockLineProps): ReactNode {
	return (
		<div className={styles['column']}>
			<div className={styles['line']}>
				<span className={styles['text']}>{children}</span>
				<span className={styles['actions']}>{actions}</span>
			</div>
		</div>
	);
}
