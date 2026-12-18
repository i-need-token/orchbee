import {
	agentConversationComposerMessages,
	agentConversationMessages,
	useOrchbeeIntl,
} from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { ConversationUsage } from '../../../../../../../../../agent-conversation-model';
import { CONVERSATION_LIMITS } from '../../../../../../../../../agent-conversation-policy';
import { formatDuration } from '../../../../../../utils/conversation-format';
import { quotaLabel } from '../../utils/usage-labels';
import styles from './UsageDetails.module.css';

interface UsageDetailsProps {
	/** The Agent's name, as the line of a context nearly full names it. */
	readonly agent: string;
	readonly id: string;
	readonly usage: ConversationUsage;
	/** The time now, against which a reset that is not today names its day. */
	readonly now: () => number;
	/** Has the Agent compact what came before; null where the view cannot ask it to. */
	readonly onCompact: (() => void) | null;
	/** Whether the Agent takes that now, which it does only between turns. */
	readonly canCompact: boolean;
}

const messages = agentConversationComposerMessages;

/**
 * What the Agent reports of its context and the person's quota, below the input box once a usage
 * button opens it: how much context is used, what happens when it fills and the way to make room in
 * it, the quota and when it resets, and how long the conversation ran and what it cost, where the
 * Agent reports them.
 */
export function UsageDetails({
	agent,
	canCompact,
	id,
	now,
	onCompact,
	usage,
}: UsageDetailsProps): ReactNode {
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
					{intl.formatMessage(messages.contextNearlyFull, { agent })}
				</p>
			) : null}
			{context === null || onCompact === null ? null : (
				<Button
					className={styles['compact']}
					disabled={!canCompact}
					size='xs'
					type='button'
					variant='secondary'
					onClick={onCompact}
				>
					{intl.formatMessage(agentConversationMessages.compact)}
				</Button>
			)}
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
