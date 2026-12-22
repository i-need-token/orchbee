import { agentConversationPageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import styles from './ReviewsLine.module.css';

interface ReviewsLineProps {
	/** How many files wait for the person to approve them or not. */
	readonly count: number;
	readonly onOpen: () => void;
}

/** The files the Agent wrote for the person to review before it goes on, and the way to them. */
export function ReviewsLine({ count, onOpen }: ReviewsLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div className={styles['column']}>
			<div className={styles['line']}>
				<span className={styles['text']}>
					{intl.formatMessage(agentConversationPageMessages.reviews, { count })}
				</span>
				<Button size='xs' variant='secondary' onClick={onOpen}>
					{intl.formatMessage(agentConversationPageMessages.reviewsOpen)}
				</Button>
			</div>
		</div>
	);
}
