import type { ReactNode } from 'react';

import { CONVERSATION_LIMITS } from '../../../../../agent-conversation-policy';
import { useConversationTime } from '../../hooks/useConversationTime';
import { formatElapsed } from '../../utils/conversation-format';
import styles from './RunningTime.module.css';

interface RunningTimeProps {
	/** When what is under way started. */
	readonly since: number;
}

/** How long something under way has gone on, once that is long enough to say. */
export function RunningTime({ since }: RunningTimeProps): ReactNode {
	const elapsed = useConversationTime() - since;
	if (elapsed < CONVERSATION_LIMITS.runningTimeMs) return null;
	return <span className={styles['root']}>{formatElapsed(elapsed)}</span>;
}
