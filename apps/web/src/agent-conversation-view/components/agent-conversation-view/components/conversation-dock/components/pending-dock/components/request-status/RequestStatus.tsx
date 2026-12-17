import { agentConversationRequestsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { RequestFailure } from '../../types/request-draft';
import styles from './RequestStatus.module.css';

interface RequestStatusProps {
	/** Whether the answer is on its way. */
	readonly busy: boolean;
	/** What kept the last answer from showing taken; null where it was taken or none was sent. */
	readonly failure: RequestFailure | null;
}

/**
 * Where a request's answer stands: on its way, turned back with the reason, or gone without its
 * effect showing, which is no failure to retry: it may have taken effect.
 */
export function RequestStatus({ busy, failure }: RequestStatusProps): ReactNode {
	const intl = useOrchbeeIntl();
	if (busy) return intl.formatMessage(agentConversationRequestsMessages.submitting);
	if (failure === null) return null;
	if (failure.kind === 'unconfirmed') {
		return intl.formatMessage(agentConversationRequestsMessages.submitUnconfirmed);
	}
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
