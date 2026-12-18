import { ProductIcon } from '@orchbee/ui/components';
import type * as React from 'react';

import styles from './ConversationBusyIcon.module.css';

interface ConversationBusyIconProps {
	/** Whether it leads a menu row, in that row's icon size, rather than standing in a button. */
	readonly menuLeading?: boolean | undefined;
}

/**
 * The spinner that stands in a way's icon while the Agent takes it, as the conversation's own shows
 * work under way; it stands still where motion is reduced.
 */
export function ConversationBusyIcon({ menuLeading }: ConversationBusyIconProps): React.ReactNode {
	return (
		<span className={styles['root']}>
			{menuLeading === true ? (
				<ProductIcon name='loading' size='menu-leading' />
			) : (
				<ProductIcon name='loading' />
			)}
		</span>
	);
}
