import { agentConversationRequestsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { RequestFailure } from '../../types/request-draft';
import styles from './RequestStatus.module.css';

interface RequestStatusProps {
	/** What kept the last answer from showing taken. */
	readonly failure: RequestFailure;
}

/**
 * Why a request's answer does not show taken: turned back, with the reason, or gone without its
 * effect showing, which is no failure to retry: it may have taken effect.
 */
export function RequestStatus({ failure }: RequestStatusProps): ReactNode {
	const intl = useOrchbeeIntl();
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
