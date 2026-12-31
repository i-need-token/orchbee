import { agentConversationComposerMessages, type IntlShape } from '@orchbee/i18n';

import type {
	ConversationContextUse,
	ConversationUsage,
} from '../../../../../../../../agent-conversation-model';
import { tokenCount } from '../../../../../utils/conversation-format';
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
				time: resetTime(intl, quota.resetsAt, now).time,
			});
}

/** The room a conversation has until the Agent compacts it: how much of it is taken, and the tokens left. */
interface ContextRoom {
	/** From 0 to 1, in whole hundredths; 1 only once nothing is left. */
	readonly share: number;
	readonly left: number;
}

/** The room of a conversation in its context; null where the Agent does not tell it, or not now. */
export function contextRoom({ compactsAt, size }: ConversationContextUse): ContextRoom | null {
	if (compactsAt === null || size.kind === 'compacted') return null;
	const left = Math.max(0, compactsAt - size.tokens);
	const hundredths = Math.round((size.tokens / compactsAt) * 100);
	return { left, share: Math.min(left > 0 ? 99 : 100, Math.max(1, hundredths)) / 100 };
}

/** What the button of a conversation's context shows. */
export interface ContextFace {
	/** What it says to who cannot see it. */
	readonly label: string;
	/** What stands in it as text: the share beside the ring, or without a ring the tokens used. */
	readonly figure: string;
	/** How much of the ring is drawn as taken, from 0 to 1; null for no ring, where no room is told. */
	readonly share: number | null;
}

export function contextFace(intl: IntlShape, context: ConversationContextUse): ContextFace {
	const { size } = context;
	if (size.kind === 'compacted') {
		return { figure: '', label: intl.formatMessage(messages.usageContextCompacted), share: 0 };
	}
	const room = contextRoom(context);
	if (room === null) {
		const used = tokenCount(size.tokens);
		return {
			figure: intl.formatMessage(messages.usageContextChip, { used }),
			label: intl.formatMessage(messages.usageContextTaken, { used }),
			share: null,
		};
	}
	const { left, share } = room;
	return {
		figure: intl.formatNumber(share, { style: 'percent' }),
		label: intl.formatMessage(messages.usageContextFill, { left: tokenCount(left), share }),
		share,
	};
}
