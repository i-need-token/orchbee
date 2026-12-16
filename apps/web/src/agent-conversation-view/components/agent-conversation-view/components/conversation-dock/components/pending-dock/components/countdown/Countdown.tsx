import { agentConversationRequestsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import { useConversationTime } from '../../../../../../hooks/useConversationTime';
import { formatDuration } from '../../../../../../utils/conversation-format';
import styles from './Countdown.module.css';

interface CountdownProps {
	/** When the Agent decides by itself. */
	readonly expiresAt: number;
}

/** The time left before the Agent decides by itself, by the second, which it says it does. */
export function Countdown({ expiresAt }: CountdownProps): ReactNode {
	const intl = useOrchbeeIntl();
	const now = useConversationTime();
	const left = Math.max(0, Math.ceil((expiresAt - now) / 1000) * 1000);
	return (
		<p className={styles['root']}>
			{intl.formatMessage(agentConversationRequestsMessages.countdown, {
				time: formatDuration(intl, left),
			})}
		</p>
	);
}
