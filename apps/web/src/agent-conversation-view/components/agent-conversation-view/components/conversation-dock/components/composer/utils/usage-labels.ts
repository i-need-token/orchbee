import { agentConversationComposerMessages, type IntlShape } from '@orchbee/i18n';

import type { ConversationUsage } from '../../../../../../../../agent-conversation-model';

const messages = agentConversationComposerMessages;

/** When a reset comes: its time today, its day and time later. */
function resetTime(intl: IntlShape, at: number, now: number): string {
	const sameDay = new Date(at).toDateString() === new Date(now).toDateString();
	return sameDay
		? intl.formatTime(at, { hour: 'numeric', minute: '2-digit' })
		: intl.formatDate(at, { day: 'numeric', hour: 'numeric', minute: '2-digit', month: 'short' });
}

/** How much of the person's quota is used, and when it resets where the Agent says. */
export function quotaLabel(
	intl: IntlShape,
	quota: NonNullable<ConversationUsage['quota']>,
	now: number,
): string {
	return quota.resetsAt === null
		? intl.formatMessage(messages.quotaChipNoReset, { share: quota.used })
		: intl.formatMessage(messages.quotaChip, {
				share: quota.used,
				time: resetTime(intl, quota.resetsAt, now),
			});
}

/** How much of its context the Agent uses. */
export function contextLabel(intl: IntlShape, share: number): string {
	return intl.formatMessage(messages.contextChip, { share });
}
