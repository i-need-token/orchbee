import { useMemo, type ReactNode } from 'react';

import {
	AgentConversationView,
	type AgentConversationViewPorts,
} from '../../../agent-conversation-view';
import type { AgentConversationLiveProps } from '../../agent-conversation-live-contract';

/**
 * A conversation read from its Agent's record as it grows, in the conversation view: only read, so
 * `input` takes the input box's place and the view offers nothing the Agent would take.
 */
export function AgentConversationLive({
	conversation,
	feed,
	focusRequest,
	hoverless,
	input,
	island,
	ports,
}: AgentConversationLiveProps): ReactNode {
	// The view takes the same ports while the conversation shows.
	const viewPorts = useMemo<AgentConversationViewPorts>(
		() => ({
			...ports,
			// A subagent's conversation is in a record of its own, which this view does not read.
			canOpenConversation: () => false,
			openConversation: () => undefined,
			readContent: conversation.readContent,
			readConversation: () => Promise.resolve(null),
		}),
		[conversation, ports],
	);
	return (
		<AgentConversationView
			feed={feed}
			focusRequest={focusRequest}
			hoverless={hoverless}
			input={input}
			island={island}
			ports={viewPorts}
			revealRequest={null}
			showInternalSteps={false}
			trail={null}
		/>
	);
}
