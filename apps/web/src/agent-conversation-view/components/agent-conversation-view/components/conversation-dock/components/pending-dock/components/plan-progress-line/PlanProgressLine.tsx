import {
	agentConversationRequestsMessages,
	useOrchbeeIntl,
	type MessageDescriptor,
} from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import { useState, type ReactNode } from 'react';

import type {
	PlanProgress,
	PlanProgressItem,
} from '../../../../../../../../../agent-conversation-model';
import {
	planProgressSummary,
	withoutDirectionControls,
} from '../../../../../../../../../agent-conversation-policy';
import { firstLine } from '../../../../../../utils/conversation-format';
import styles from './PlanProgressLine.module.css';

interface PlanProgressLineProps {
	readonly plan: PlanProgress;
}

const STATES: Readonly<Record<PlanProgressItem['state'], MessageDescriptor>> = {
	doing: agentConversationRequestsMessages.progressDoing,
	done: agentConversationRequestsMessages.progressDone,
	failed: agentConversationRequestsMessages.progressFailed,
	skipped: agentConversationRequestsMessages.progressSkipped,
	todo: agentConversationRequestsMessages.progressTodo,
};

/**
 * Where the plan the Agent keeps stands, in a line: how many steps are done of how many, and the one
 * under way. It opens to every step with how it stands.
 */
export function PlanProgressLine({ plan }: PlanProgressLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const [open, setOpen] = useState(false);
	const { current, done, total } = planProgressSummary(plan);
	const messages = agentConversationRequestsMessages;
	return (
		<div className={styles['root']}>
			<button
				aria-expanded={open}
				className={styles['line']}
				type='button'
				onClick={() => setOpen(!open)}
			>
				<ProductIcon name='checklist' size='menu-leading' />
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
				<ProductIcon name={open ? 'chevron-down' : 'chevron-right'} size='disclosure' />
			</button>
			{open ? (
				<ol className={styles['items']}>
					{plan.items.map((item, index) => (
						// A plan's steps have no ids of their own; their places are theirs.
						<li key={index} className={styles['item']} data-state={item.state}>
							<span className={styles['state']}>{intl.formatMessage(STATES[item.state])}</span>
							<span className={styles['text']}>{withoutDirectionControls(item.text)}</span>
						</li>
					))}
				</ol>
			) : null}
		</div>
	);
}
