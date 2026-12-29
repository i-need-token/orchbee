import { Button } from '@orchbee/ui/components';
import type * as React from 'react';

import styles from './PageNotice.module.css';

interface PageNoticeProps {
	/** What the person can do about it, where there is something. */
	readonly action?: {
		readonly disabled: boolean;
		readonly label: string;
		readonly onPress: () => void;
	} | null;
	/** Why, where that says more. */
	readonly reason?: string | null;
	readonly text: string;
}

/** A line at a page's lower end, where it moves nothing, of what the page itself cannot say. */
export function PageNotice({
	action = null,
	reason = null,
	text,
}: PageNoticeProps): React.ReactNode {
	return (
		<div className={styles['root']} data-slot='workbench-page-notice' role='status'>
			<span className={styles['text']}>
				{text}
				{reason === null ? null : <span className={styles['reason']}>{reason}</span>}
			</span>
			{action === null ? null : (
				<Button disabled={action.disabled} size='xs' variant='outline' onClick={action.onPress}>
					{action.label}
				</Button>
			)}
		</div>
	);
}
