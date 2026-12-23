import { Button } from '@orchbee/ui/components';
import type * as React from 'react';

import styles from './PageMessage.module.css';

interface PageMessageProps {
	readonly action?: { readonly label: string; readonly onPress: () => void } | undefined;
	readonly detail?: string | undefined;
	readonly text: string;
}

/** What stands where a list has nothing to show: why, and what to do about it. */
export function PageMessage({ action, detail, text }: PageMessageProps): React.ReactNode {
	return (
		<div className={styles['root']} data-slot='processes-page-message' role='status'>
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
