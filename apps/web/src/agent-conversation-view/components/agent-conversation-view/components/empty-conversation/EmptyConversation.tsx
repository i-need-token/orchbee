import { agentConversationNavigationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button, ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { AgentConversationSource } from '../../../../../agent-conversation-model';
import { AgentProviderIcon } from '../../../../../agent-provider-icon';
import type { ConversationWay } from '../../../../agent-conversation-view-ports';
import { BusyIcon } from '../busy-icon/BusyIcon';
import styles from './EmptyConversation.module.css';

interface EmptyConversationProps {
	/** Whether the Agent takes no first message, as once it exited, which the input box says. */
	readonly away: boolean;
	/** The way back to the conversation before this one; null for none. */
	readonly previous: ConversationWay | null;
	readonly source: AgentConversationSource;
}

/**
 * What a conversation with nothing in it yet shows: the Agent's mark, a word to send it the first
 * message, and the way back to the conversation the Agent was in before, where there is one.
 */
export function EmptyConversation({ away, previous, source }: EmptyConversationProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div className={styles['root']}>
			<span className={styles['mark']}>
				<AgentProviderIcon agents={[source]} gradientPrefix='conversation-empty' />
			</span>
			{away ? null : (
				<p className={styles['words']}>
					{intl.formatMessage(agentConversationNavigationMessages.empty)}
				</p>
			)}
			{previous === null ? null : (
				<Button
					aria-disabled={previous.held === null ? undefined : true}
					className={styles['back']}
					size='sm'
					variant='ghost'
					// It keeps the keys on the way there, which the next conversation's input box takes over.
					onClick={previous.held === null ? () => previous.take() : undefined}
				>
					{previous.underWay ? <BusyIcon /> : <ProductIcon name='history' size='menu-leading' />}
					{intl.formatMessage(agentConversationNavigationMessages.previousConversation)}
				</Button>
			)}
		</div>
	);
}
