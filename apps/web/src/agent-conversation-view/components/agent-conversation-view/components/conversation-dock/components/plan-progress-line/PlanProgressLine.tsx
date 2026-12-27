import { agentConversationRequestsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import { useId, useState, type ReactNode } from 'react';

import type { PlanProgress } from '../../../../../../../agent-conversation-model';
import {
	planProgressSummary,
	withoutDirectionControls,
} from '../../../../../../../agent-conversation-policy';
import { firstLine } from '../../../../utils/conversation-format';
import { PlanSteps } from '../../../plan-steps/PlanSteps';
import { DockLine } from '../dock-line/DockLine';
import styles from './PlanProgressLine.module.css';

interface PlanProgressLineProps {
	readonly plan: PlanProgress;
}

/**
 * Where the plan the Agent keeps stands, in a line: how many steps are done of how many, and the one
 * under way. It opens to every step with how it stands.
 */
export function PlanProgressLine({ plan }: PlanProgressLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const stepsId = useId();
	const [open, setOpen] = useState(false);
	const { current, done, total } = planProgressSummary(plan);
	const messages = agentConversationRequestsMessages;
	return (
		<div>
			<DockLine
				icon={<ProductIcon name='checklist' />}
				toggle={{ controls: stepsId, onToggle: () => setOpen(!open), open }}
			>
				<span className={styles['words']}>
					<span className={styles['count']}>
						{intl.formatMessage(messages.progressLine, { done, total })}
					</span>
					{current === null ? null : (
						<span className={styles['now']}>
							{intl.formatMessage(messages.progressNow, {
								step: withoutDirectionControls(firstLine(current.text)),
							})}
						</span>
					)}
				</span>
			</DockLine>
			{open ? (
				<div className={styles['steps']} id={stepsId}>
					<PlanSteps steps={plan.items} />
				</div>
			) : null}
		</div>
	);
}
