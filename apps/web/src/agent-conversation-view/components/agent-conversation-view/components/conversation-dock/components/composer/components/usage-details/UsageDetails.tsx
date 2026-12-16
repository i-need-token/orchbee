import { agentConversationComposerMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { ConversationUsage } from '../../../../../../../../../agent-conversation-model';
import { CONVERSATION_LIMITS } from '../../../../../../../../../agent-conversation-policy';
import { formatDuration } from '../../../../../../utils/conversation-format';
import { quotaLabel } from '../../utils/usage-labels';
import styles from './UsageDetails.module.css';

interface UsageDetailsProps {
	readonly id: string;
	readonly usage: ConversationUsage;
	/** The time now, against which a reset that is not today names its day. */
	readonly now: () => number;
}

const messages = agentConversationComposerMessages;

/**
 * What the Agent reports of its context and the person's quota, below the input box once a usage
 * button opens it: how much context is used and what happens when it fills, the quota and when it
 * resets, and how long the conversation ran and what it cost, where the Agent reports them.
 */
export function UsageDetails({ id, now, usage }: UsageDetailsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { context, cost, durationMs, quota } = usage;
	return (
		<section
			aria-label={intl.formatMessage(messages.usageLabel)}
			className={styles['root']}
			id={id}
		>
			{context === null ? null : (
				<p className={styles['line']}>
					{intl.formatMessage(messages.usageContext, { share: context })}
				</p>
			)}
			{context !== null && context >= CONVERSATION_LIMITS.contextWarning ? (
				<p className={styles['line']} data-warning=''>
					{intl.formatMessage(messages.contextNearlyFull)}
				</p>
			) : null}
			{quota === null ? null : <p className={styles['line']}>{quotaLabel(intl, quota, now())}</p>}
			{durationMs === null ? null : (
				<p className={styles['line']}>
					{intl.formatMessage(messages.usageDuration, {
						duration: formatDuration(intl, durationMs),
					})}
				</p>
			)}
			{cost === null ? null : (
				<p className={styles['line']}>
					{intl.formatMessage(messages.usageCost, {
						cost: intl.formatNumber(cost.amount, { currency: cost.currency, style: 'currency' }),
					})}
				</p>
			)}
		</section>
	);
}
