import { Button } from '@orchbee/ui/components';
import type * as React from 'react';

import styles from './PageMessage.module.css';

interface PageMessageProps {
	readonly action?: { readonly label: string; readonly onPress: () => void } | undefined;
	readonly detail?: string | undefined;
	readonly text: string;
	/** Whether it tells of a wait, which is mostly over before anyone could read of it. */
	readonly waiting?: boolean;
}

/** What stands where a page has nothing to show: why, and what to do about it. */
export function PageMessage({
	action,
	detail,
	text,
	waiting = false,
}: PageMessageProps): React.ReactNode {
	return (
		<div
			className={styles['root']}
			data-slot='workbench-page-message'
			data-waiting={waiting ? '' : undefined}
			role='status'
		>
			<p className={styles['text']}>{text}</p>
			{detail === undefined ? null : <p className={styles['detail']}>{detail}</p>}
			{action === undefined ? null : (
				<Button className={styles['action']} size='sm' variant='outline' onClick={action.onPress}>
					{action.label}
				</Button>
			)}
		</div>
	);
}
