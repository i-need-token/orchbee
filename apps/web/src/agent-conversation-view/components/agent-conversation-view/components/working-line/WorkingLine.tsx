import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import { useConversationTime } from '../../hooks/useConversationTime';
import { formatDuration } from '../../utils/conversation-format';
import { ProcessLine } from '../process-line/ProcessLine';
import styles from './WorkingLine.module.css';

interface WorkingLineProps {
	/** When the turn started; null where the source does not say. */
	readonly since: number | null;
}

/**
 * The line at the top of a turn under way: how long the Agent has worked on it, counting on once a
 * second. Once the turn ends, the line that folds its process takes its place.
 */
export function WorkingLine({ since }: WorkingLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const now = useConversationTime();
	const elapsed = since === null ? null : now - since;
	const words =
		elapsed === null || elapsed < 1000
			? intl.formatMessage(agentConversationMessages.foldWorkingUntimed)
			: intl.formatMessage(agentConversationMessages.foldWorking, {
					duration: (
						<span key='duration' className={styles['duration']}>
							{formatDuration(intl, elapsed)}
						</span>
					),
				});
	return <ProcessLine open={null} words={words} />;
}
