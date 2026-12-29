import type * as React from 'react';

import styles from './PageMessage.module.css';

interface PageMessageProps {
	readonly detail?: string;
	readonly text: string;
	/** Whether it tells of a wait, which is mostly over before anyone could read of it. */
	readonly waiting?: boolean;
}

/** What stands on the page while there are no numbers. */
export function PageMessage({ detail, text, waiting = false }: PageMessageProps): React.ReactNode {
	return (
		<div className={styles['root']} data-waiting={waiting ? '' : undefined} role='status'>
			<p className={styles['text']}>{text}</p>
			{detail === undefined ? null : <p className={styles['detail']}>{detail}</p>}
		</div>
	);
}
