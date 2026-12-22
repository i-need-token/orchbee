import type { IntlShape } from '@orchbee/i18n';

import type { AgentConversation } from '../agent-conversation-model';
import { agentName } from '../agent-conversation-view';
import type { LiveInputActions, LiveInputSources } from './agent-conversation-live-contract';
import { commandTime, neededCommandArgument } from './agent-command-words';
import { conversationAttach } from './conversationAttach';
import { conversationSuggestions } from './conversationSuggestions';

/**
 * What the input box takes besides words, for a conversation whose Agent runs and for one that is
 * still to start it: the files the person adds, those they name after `@`, and the Agent's commands
 * after `/`, with when each goes and what it needs after it. `conversation` is the one that shows now.
 */
export function inputActions(
	intl: IntlShape,
	conversation: () => AgentConversation,
	{ commands, findFiles, storeFile }: LiveInputSources,
): LiveInputActions {
	const agent = (): string => agentName(intl, conversation().source);
	const suggest = conversationSuggestions(intl, conversation, findFiles, commands);
	return {
		...(storeFile === null ? {} : { attach: conversationAttach(intl, agent, storeFile) }),
		commandTime: (command) => commandTime(conversation().source, command),
		neededArgument: (command) => neededCommandArgument(intl, conversation().source, command),
		...(suggest === undefined ? {} : { suggest }),
	};
}
