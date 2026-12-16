import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { PlaceholderRow } from '../../../../../agent-conversation-policy';
import styles from './ReadingPlaceholder.module.css';

interface ReadingPlaceholderProps {
	readonly row: PlaceholderRow;
}

/** Stands for the start of the conversation while it is read, as tall as it is guessed to be. */
export function ReadingPlaceholder({ row }: ReadingPlaceholderProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div
			className={styles['root']}
			style={{ '--ob-comp-agent-conversation-placeholder-height': `${String(row.height)}px` }}
		>
			<p className={styles['label']}>
				{intl.formatMessage(agentConversationMessages.readingEarlier)}
			</p>
		</div>
	);
}
