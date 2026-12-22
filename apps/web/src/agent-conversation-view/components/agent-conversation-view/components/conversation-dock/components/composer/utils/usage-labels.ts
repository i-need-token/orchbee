import { agentConversationComposerMessages, type IntlShape } from '@orchbee/i18n';

import type { ConversationUsage } from '../../../../../../../../agent-conversation-model';
import { resetTime } from '../../../../../utils/resetTime';

const messages = agentConversationComposerMessages;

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
