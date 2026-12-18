import { agentConversationComposerMessages, type IntlShape } from '@orchbee/i18n';

import type {
	AgentConversationSource,
	ConversationActivity,
} from '../../../../agent-conversation-model';
import type { ConversationStart } from '../../../agent-conversation-view-ports';
import { agentName } from './agentName';

const messages = agentConversationComposerMessages;

/**
 * The state of an Agent while it starts with the first message: waiting while it asks the person
 * something first, working otherwise; null for one that has not started or has started.
 */
export function startingState(
	start: ConversationStart | null | undefined,
): 'waiting' | 'working' | null {
	switch (start?.progress ?? null) {
		case null:
			return null;
		case 'asking':
			return 'waiting';
		case 'starting':
		case 'taken':
		case 'taking':
			return 'working';
	}
}

/**
 * What the line under the first message of a conversation says while its Agent starts with it: the
 * Agent starting or taking the message, in place of its work, or waiting for the person; the Agent's
 * own activity otherwise, as once it took the message.
 */
export function startingActivity(
	intl: IntlShape,
	activity: ConversationActivity | null,
	start: ConversationStart | null | undefined,
	source: AgentConversationSource,
): ConversationActivity | null {
	const state = startingState(start);
	if (state === null || start?.progress === 'taken') return activity;
	const words = start?.progress === 'taking' ? messages.startTaking : messages.startStarting;
	return {
		compactingSince: null,
		label:
			state === 'waiting' ? null : intl.formatMessage(words, { agent: agentName(intl, source) }),
		retry: null,
		state,
		stopping: false,
		turnStartedAt: activity?.turnStartedAt ?? null,
	};
}
