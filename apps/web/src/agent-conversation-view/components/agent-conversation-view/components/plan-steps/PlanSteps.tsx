import {
	agentConversationRequestsMessages,
	useOrchbeeIntl,
	type MessageDescriptor,
} from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { ConversationPlanEntry } from '../../../../../agent-conversation-model';
import { withoutDirectionControls } from '../../../../../agent-conversation-policy';
import styles from './PlanSteps.module.css';

interface PlanStepsProps {
	readonly steps: readonly ConversationPlanEntry[];
}

const messages = agentConversationRequestsMessages;

const STATUSES: Readonly<Record<ConversationPlanEntry['status'], MessageDescriptor>> = {
	completed: messages.progressDone,
	failed: messages.progressFailed,
	'in-progress': messages.progressDoing,
	pending: messages.progressTodo,
	skipped: messages.progressSkipped,
};

/** The steps the Agent goes through, each with how it stands. */
export function PlanSteps({ steps }: PlanStepsProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<ol className={styles['root']}>
			{steps.map(({ status, text }, index) => (
				// Steps have no ids of their own; their places are theirs.
				<li key={index} className={styles['item']} data-status={status}>
					<span className={styles['status']}>{intl.formatMessage(STATUSES[status])}</span>
					<span className={styles['text']}>{withoutDirectionControls(text)}</span>
				</li>
			))}
		</ol>
	);
}
