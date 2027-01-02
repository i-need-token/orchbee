import { agentConversationNavigationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type * as React from 'react';

import type { ConversationHeading } from '../../../../../../../../../agent-conversation-view';
import { ConversationWayButton } from './components/conversation-way-button/ConversationWayButton';
import styles from './ConversationWays.module.css';

interface ConversationWaysProps {
	/** What tells the ways from the conversation that shows; null draws none. */
	readonly heading: ConversationHeading | null;
}

/**
 * The ways from the conversation that shows to another one of the same Agent, as icons among the
 * actions of its header: a new conversation, and the list of earlier ones.
 */
export function ConversationWays({ heading }: ConversationWaysProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	if (heading === null || (heading.fresh === null && heading.earlier === null)) return null;
	const { earlier, fresh } = heading;
	return (
		<div className={styles['root']}>
			{fresh === null ? null : (
				<ConversationWayButton
					icon='add'
					label={intl.formatMessage(agentConversationNavigationMessages.newConversation)}
					way={fresh}
					onPress={() => fresh.take()}
				/>
			)}
			{earlier === null ? null : (
				<ConversationWayButton
					icon='history'
					label={intl.formatMessage(agentConversationNavigationMessages.earlierConversation)}
					openAt={earlier.openAt}
					way={earlier}
					onPress={earlier.toggle}
				/>
			)}
		</div>
	);
}
