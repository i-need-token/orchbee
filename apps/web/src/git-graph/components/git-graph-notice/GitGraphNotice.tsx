import type { ReactNode } from 'react';

import styles from './GitGraphNotice.module.css';

interface GitGraphNoticeProps {
	/** What to do about it. */
	readonly children?: ReactNode;
	readonly detail?: string | undefined;
	readonly title: string;
}

/** Why there is no commit to see, in the middle of where they would be. */
export function GitGraphNotice({ children, detail, title }: GitGraphNoticeProps): ReactNode {
	return (
		<div className={styles['root']} role='status'>
			<h2 className={styles['title']}>{title}</h2>
			{detail === undefined || detail === '' ? null : <p className={styles['detail']}>{detail}</p>}
			{children}
		</div>
	);
}
