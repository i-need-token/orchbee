import {
	agentConversationRequestsMessages,
	useOrchbeeIntl,
	type MessageDescriptor,
} from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { ConversationPlan } from '../../../../../agent-conversation-model';
import {
	CONVERSATION_LIMITS,
	textAtHand,
	type PlanRow,
} from '../../../../../agent-conversation-policy';
import { CopyButton } from '../copy-button/CopyButton';
import { FoldedMarkdown } from '../folded-markdown/FoldedMarkdown';
import styles from './PlanCard.module.css';

interface PlanCardProps {
	readonly row: PlanRow;
}

const messages = agentConversationRequestsMessages;

const REVIEWS: Readonly<Record<NonNullable<ConversationPlan['review']>, MessageDescriptor>> = {
	approved: messages.planApproved,
	awaiting: messages.planAwaiting,
	rejected: messages.planRejected,
	superseded: messages.planSuperseded,
};

/**
 * A plan the Agent wrote, in a card of its own: titled "Plan", where the person stands on it at
 * the top right, in the yellow of what waits for them while it does and gray once settled, and the
 * plan laid out as Markdown, folded to its first lines until someone shows all of it.
 */
export function PlanCard({ row }: PlanCardProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { plan } = row;
	return (
		<section className={styles['card']} data-review={plan.review ?? undefined}>
			<header className={styles['header']}>
				<ProductIcon name='checklist' size='menu-leading' />
				<h3 className={styles['title']}>{intl.formatMessage(messages.planTitle)}</h3>
				{plan.review === null ? null : (
					<span className={styles['state']}>{intl.formatMessage(REVIEWS[plan.review])}</span>
				)}
				<CopyButton
					label={intl.formatMessage(messages.planCopy)}
					text={() => textAtHand(plan.text)}
				/>
			</header>
			<div className={styles['body']}>
				<FoldedMarkdown
					lines={CONVERSATION_LIMITS.messageLines}
					part='plan'
					row={row}
					text={plan.text}
				/>
			</div>
		</section>
	);
}
