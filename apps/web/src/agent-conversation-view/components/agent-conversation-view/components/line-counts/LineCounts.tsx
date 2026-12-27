import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import styles from './LineCounts.module.css';

interface LineCountsProps {
	/** How many lines came; null where nothing says. */
	readonly added: number | null;
	/** How many went; null where nothing says. */
	readonly removed: number | null;
}

/** How many lines a change added and removed, in the colors every count of lines takes. */
export function LineCounts({ added, removed }: LineCountsProps): ReactNode {
	const intl = useOrchbeeIntl();
	if (added === null && removed === null) return null;
	return (
		<span className={styles['root']}>
			{added === null ? null : (
				<span className={styles['added']}>
					{intl.formatMessage(agentConversationMessages.linesAdded, { count: added })}
				</span>
			)}
			{removed === null ? null : (
				<span className={styles['removed']}>
					{intl.formatMessage(agentConversationMessages.linesRemoved, { count: removed })}
				</span>
			)}
		</span>
	);
}
