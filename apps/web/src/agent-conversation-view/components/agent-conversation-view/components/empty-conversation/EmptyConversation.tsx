import { agentConversationNavigationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { AgentConversationSource } from '../../../../../agent-conversation-model';
import { AgentProviderIcon } from '../../../../../agent-provider-icon';
import styles from './EmptyConversation.module.css';

interface EmptyConversationProps {
	readonly source: AgentConversationSource;
}

/**
 * What a conversation with nothing in it yet shows: the Agent's mark, and a word to send it the
 * first message.
 */
export function EmptyConversation({ source }: EmptyConversationProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div className={styles['root']}>
			<span className={styles['mark']}>
				<AgentProviderIcon agents={[source]} gradientPrefix='conversation-empty' />
			</span>
			<p className={styles['words']}>
				{intl.formatMessage(agentConversationNavigationMessages.empty)}
			</p>
		</div>
	);
}
