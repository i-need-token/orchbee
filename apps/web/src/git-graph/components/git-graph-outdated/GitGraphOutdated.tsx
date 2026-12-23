import type { ReactNode } from 'react';

import styles from './GitGraphOutdated.module.css';

interface GitGraphOutdatedProps {
	/** What to do about it. */
	readonly children?: ReactNode;
	/** What Git said. */
	readonly detail: string;
	readonly title: string;
}

/** Why the graph below may not be the latest, above it. */
export function GitGraphOutdated({ children, detail, title }: GitGraphOutdatedProps): ReactNode {
	return (
		<div className={styles['root']} role='status'>
			<div className={styles['words']}>
				<span>{title}</span>
				{detail === '' ? null : <span className={styles['detail']}>{detail}</span>}
			</div>
			{children}
		</div>
	);
}
