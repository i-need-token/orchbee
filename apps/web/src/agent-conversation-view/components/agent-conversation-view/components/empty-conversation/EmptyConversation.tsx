import { agentConversationNavigationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button, ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { AgentConversationSource } from '../../../../../agent-conversation-model';
import { AgentProviderIcon } from '../../../../../agent-provider-icon';
import type { ConversationWay } from '../../../../agent-conversation-view-ports';
import { BusyIcon } from '../busy-icon/BusyIcon';
import styles from './EmptyConversation.module.css';

interface EmptyConversationProps {
	/** The way back to the conversation before this one; null for none. */
	readonly previous: ConversationWay | null;
	readonly source: AgentConversationSource;
	/**
	 * Whether the Agent takes a first message now: neither once it exited nor while it asks first, nor
	 * where the view has no input box.
	 */
	readonly takesMessage: boolean;
}

/**
 * What a conversation with nothing in it yet shows: the Agent's mark, a word to send it the first
 * message, and the way back to the conversation the Agent was in before, where there is one.
 */
export function EmptyConversation({
	previous,
	source,
	takesMessage,
}: EmptyConversationProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div className={styles['root']}>
			<span className={styles['mark']}>
				<AgentProviderIcon agents={[source]} gradientPrefix='conversation-empty' />
			</span>
			{takesMessage ? (
				<p className={styles['words']}>
					{intl.formatMessage(agentConversationNavigationMessages.empty)}
				</p>
			) : null}
			{previous === null ? null : (
				<Button
					aria-disabled={previous.held === null ? undefined : true}
					className={styles['back']}
					size='sm'
					variant='ghost'
					// It keeps the keys on the way there, which the next conversation's input box takes over.
					onClick={() => previous.take()}
				>
					{previous.underWay ? <BusyIcon /> : <ProductIcon name='history' size='menu-leading' />}
					{intl.formatMessage(agentConversationNavigationMessages.previousConversation)}
				</Button>
			)}
		</div>
	);
}
