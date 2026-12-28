import { agentConversationComposerMessages, type IntlShape } from '@orchbee/i18n';

import type {
	AgentConversationSource,
	ConversationActivity,
} from '../../../../agent-conversation-model';
import { onlyTells } from '../../../../agent-conversation-policy';
import type { ConversationSnapshot } from '../../../agent-conversation-view-ports';
import { agentName } from './agentName';

/** What the view knows of an Agent that starts, its page among it. */
type Starting = Pick<ConversationSnapshot, 'agentPage' | 'awaited' | 'start'>;

const messages = agentConversationComposerMessages;

/**
 * The state of an Agent while it starts with the first message, or again with one sent since: waiting
 * while it asks the person something first, working otherwise, as while it signs in by itself; null
 * for one that has not started or has started, or that starts again with nothing sent.
 */
export function startingState({
	agentPage,
	awaited,
	start,
}: Starting): 'waiting' | 'working' | null {
	switch (start?.progress ?? awaited ?? null) {
		case null:
			return null;
		case 'asking':
			return agentPage && onlyTells(agentPage) ? 'working' : 'waiting';
		case 'starting':
		case 'taken':
		case 'taking':
			return 'working';
	}
}

/**
 * What the line under a message says while the Agent it is for starts: the Agent starting or taking the
 * message, in place of its work, or waiting for the person; the Agent's own activity otherwise, as
 * once it took the message.
 */
export function startingActivity(
	intl: IntlShape,
	activity: ConversationActivity | null,
	starting: Starting,
	source: AgentConversationSource,
): ConversationActivity | null {
	const { start } = starting;
	const state = startingState(starting);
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
