import { agentConversationRequestsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import styles from './RequestStatus.module.css';

interface RequestStatusProps {
	/** Whether the answer is on its way. */
	readonly busy: boolean;
	/** Why the last answer did not reach the Agent, where it did not; null where it did or none was sent. */
	readonly failure: { readonly reason: string | null } | null;
}

/** Where a request's answer stands: on its way, or turned back with the reason. */
export function RequestStatus({ busy, failure }: RequestStatusProps): ReactNode {
	const intl = useOrchbeeIntl();
	if (busy) return intl.formatMessage(agentConversationRequestsMessages.submitting);
	if (failure === null) return null;
	return (
		<span className={styles['failure']}>
			{failure.reason === null
				? intl.formatMessage(agentConversationRequestsMessages.submitFailedPlain)
				: intl.formatMessage(agentConversationRequestsMessages.submitFailed, {
						reason: failure.reason,
					})}
		</span>
	);
}
