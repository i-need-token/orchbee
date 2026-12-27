import { agentConversationComposerMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { ConversationUsage } from '../../../../../../../../../agent-conversation-model';
import { formatDuration } from '../../../../../../utils/conversation-format';
import { quotaLabel } from '../../utils/usage-labels';
import {
	ContextDetails,
	type ContextDetailsActions,
} from './components/context-details/ContextDetails';
import styles from './UsageDetails.module.css';

interface UsageDetailsProps extends ContextDetailsActions {
	/** The Agent's name, as what it does by itself names it. */
	readonly agent: string;
	readonly usage: ConversationUsage;
	/** The time now, against which a reset that is not today names its day. */
	readonly now: () => number;
}

const messages = agentConversationComposerMessages;

/**
 * What the Agent used, once the usage button opens it: how much of its context, with the way to make
 * room in it, then the person's quota and when it resets, and how long the conversation ran and what
 * it cost, where the Agent reports them.
 */
export function UsageDetails({
	agent,
	canCompact,
	now,
	onCompact,
	onDetails,
	usage,
}: UsageDetailsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { context, cost, durationMs, quota } = usage;
	const lines: string[] = [];
	if (quota !== null) lines.push(quotaLabel(intl, quota, now()));
	if (durationMs !== null) {
		const duration = formatDuration(intl, durationMs);
		lines.push(intl.formatMessage(messages.usageDuration, { duration }));
	}
	if (cost !== null) {
		const { amount, currency } = cost;
		const written = intl.formatNumber(amount, { currency, style: 'currency' });
		lines.push(intl.formatMessage(messages.usageCost, { cost: written }));
	}
	return (
		<section aria-label={intl.formatMessage(messages.usageLabel)} className={styles['root']}>
			{context === null ? null : (
				<ContextDetails
					agent={agent}
					canCompact={canCompact}
					context={context}
					onCompact={onCompact}
					onDetails={onDetails}
				/>
			)}
			{lines.length === 0 ? null : (
				<div className={styles['lines']}>
					{lines.map((line) => (
						<p key={line} className={styles['line']}>
							{line}
						</p>
					))}
				</div>
			)}
		</section>
	);
}
