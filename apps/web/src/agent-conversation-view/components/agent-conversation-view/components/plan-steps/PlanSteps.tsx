import {
	agentConversationRequestsMessages,
	useOrchbeeIntl,
	type MessageDescriptor,
} from '@orchbee/i18n';
import { ProductIcon, type ProductIconName } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { ConversationPlanEntry } from '../../../../../agent-conversation-model';
import { withoutDirectionControls } from '../../../../../agent-conversation-policy';
import { AgentStateGlyph } from '../../../../../agent-state-glyph';
import styles from './PlanSteps.module.css';

interface PlanStepsProps {
	readonly steps: readonly ConversationPlanEntry[];
}

type StepStatus = ConversationPlanEntry['status'];

const messages = agentConversationRequestsMessages;

const STATUSES: Readonly<Record<StepStatus, MessageDescriptor>> = {
	completed: messages.progressDone,
	failed: messages.progressFailed,
	'in-progress': messages.progressDoing,
	pending: messages.progressTodo,
	skipped: messages.progressSkipped,
};

const ICONS: Readonly<Record<Exclude<StepStatus, 'in-progress'>, ProductIconName>> = {
	completed: 'check',
	failed: 'error',
	pending: 'circle-outline',
	skipped: 'exclude',
};

/** The steps the Agent goes through, each with a sign of how it stands. */
export function PlanSteps({ steps }: PlanStepsProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<ol className={styles['root']}>
			{steps.map(({ status, text }, index) => (
				// Steps have no ids of their own; their places are theirs.
				<li key={index} className={styles['item']} data-status={status}>
					<span
						aria-label={intl.formatMessage(STATUSES[status])}
						className={styles['status']}
						role='img'
					>
						{status === 'in-progress' ? (
							<AgentStateGlyph status={{ shape: 'hex', tone: 'working' }} />
						) : (
							<ProductIcon name={ICONS[status]} />
						)}
					</span>
					<span className={styles['text']}>{withoutDirectionControls(text)}</span>
				</li>
			))}
		</ol>
	);
}
