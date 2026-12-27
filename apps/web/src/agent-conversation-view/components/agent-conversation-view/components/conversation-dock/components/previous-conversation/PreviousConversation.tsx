import { agentConversationNavigationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button, ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { ConversationWay } from '../../../../../../agent-conversation-view-ports';
import { BusyIcon } from '../../../busy-icon/BusyIcon';
import styles from './PreviousConversation.module.css';

interface PreviousConversationProps {
	readonly way: ConversationWay;
}

/** The way back to the conversation the Agent was in before, where its conversations cannot be listed. */
export function PreviousConversation({ way }: PreviousConversationProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div className={styles['root']}>
			<Button
				aria-disabled={way.held === null ? undefined : true}
				className={styles['button']}
				size='sm'
				variant='ghost'
				// It keeps the keys on the way there, which the next conversation's input box takes over.
				onClick={() => way.take()}
			>
				{way.underWay ? <BusyIcon /> : <ProductIcon name='history' size='menu-leading' />}
				{intl.formatMessage(agentConversationNavigationMessages.previousConversation)}
			</Button>
		</div>
	);
}
