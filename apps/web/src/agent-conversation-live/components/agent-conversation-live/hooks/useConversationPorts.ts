import { useMemo } from 'react';

import type {
	AgentConversationViewPorts,
	ConversationOrigin,
} from '../../../../agent-conversation-view';
import type { AgentConversation, ConversationLink } from '../../../../agent-conversation-model';
import type {
	LiveConversation,
	LiveConversationFeed,
	LiveConversationPorts,
	LiveSubagentRecords,
} from '../../../agent-conversation-live-contract';
import { readSubagent } from '../../../readSubagent';
import { withMainRequests } from '../../../withMainRequests';

interface ConversationPortsOptions {
	readonly conversation: Pick<LiveConversation, 'readContent' | 'reader'>;
	readonly feed: LiveConversationFeed;
	/** Shows a subagent's conversation in this one's place. */
	readonly open: (link: ConversationLink, origin: ConversationOrigin) => void;
	readonly ports: LiveConversationPorts;
	readonly subagents: LiveSubagentRecords;
}

/**
 * What the view of a conversation, the main one or a subagent's, asks of the window: the same object
 * while that conversation shows. Every subagent it started has a conversation that opens from its
 * card, read from a record of its own.
 */
export function useConversationPorts({
	conversation,
	feed,
	open,
	ports,
	subagents,
}: ConversationPortsOptions): AgentConversationViewPorts {
	return useMemo(
		() => ({
			...ports,
			canOpenConversation: () => true,
			followConversation: (link, read) => {
				let stopTelling: (() => void) | null = null;
				const stopReading = readSubagent(
					{
						kept: null,
						link,
						main: feed,
						opened: false,
						reader: conversation.reader,
						subagents,
					},
					{
						shown: (_conversation, own) => {
							const shown = withMainRequests(own, feed, link);
							let told: AgentConversation | null = null;
							const tell = (): void => {
								const { conversation: now } = shown.current();
								if (now === told) return;
								told = now;
								read(now);
							};
							stopTelling?.();
							stopTelling = shown.subscribe(tell);
							tell();
						},
						unreadable: () => read(null),
					},
				);
				return () => {
					stopTelling?.();
					stopReading();
				};
			},
			openConversation: open,
			readContent: conversation.readContent,
		}),
		[conversation, feed, open, ports, subagents],
	);
}
