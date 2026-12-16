import { useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import { CONVERSATION_LIMITS } from '../../../../../agent-conversation-policy';
import { useConversationTime } from '../../hooks/useConversationTime';
import { formatDuration } from '../../utils/conversation-format';
import styles from './RunningTime.module.css';

interface RunningTimeProps {
	/** When what is under way started. */
	readonly since: number;
}

/** How long something under way has gone on, once that is long enough to say. */
export function RunningTime({ since }: RunningTimeProps): ReactNode {
	const intl = useOrchbeeIntl();
	const elapsed = useConversationTime() - since;
	if (elapsed < CONVERSATION_LIMITS.runningTimeMs) return null;
	return <span className={styles['root']}>{formatDuration(intl, elapsed)}</span>;
}
