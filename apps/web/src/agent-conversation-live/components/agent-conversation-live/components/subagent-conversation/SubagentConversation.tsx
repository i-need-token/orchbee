import { useMemo, type ReactNode } from 'react';

import {
	AgentConversationView,
	type ConversationFeed,
	type ConversationFocusRequest,
	type ConversationOrigin,
	type ConversationTrail,
} from '../../../../../agent-conversation-view';
import type { ConversationLink } from '../../../../../agent-conversation-model';
import type { AgentConversationLiveProps } from '../../../../agent-conversation-live-contract';
import { withMainRequests } from '../../../../withMainRequests';
import { useConversationPorts } from '../../hooks/useConversationPorts';
import { useOpenedSubagent, type OpenedSubagent } from '../../hooks/useOpenedSubagent';

interface SubagentConversationProps extends Pick<
	AgentConversationLiveProps,
	'focusRequest' | 'hoverless' | 'ports' | 'subagents'
> {
	/** The conversations it was opened from, the main one first, each with the way back to it. */
	readonly ancestors: ConversationTrail['ancestors'];
	/** The main conversation as its own view shows it, whose requests show here too. */
	readonly main: ConversationFeed;
	/** Shows another subagent, started with this one, in its place. */
	readonly open: (link: ConversationLink, origin: ConversationOrigin) => void;
	readonly opened: OpenedSubagent;
	/** Goes back to the main conversation with this item of it in sight. */
	readonly reveal: ConversationTrail['reveal'];
}

/** Has the conversation take the keys from the one it was opened from. */
const OPENED: ConversationFocusRequest = { target: 'list' };

/**
 * A subagent's conversation in the place of the one it was opened from, with the way back to each
 * conversation on the path to it. It is only read, since the subagent takes its messages from the
 * Agent that started it alone, but whatever waits for the person meanwhile, whoever asks, shows here
 * too and is answered as in the main conversation. A subagent of its own opens from its card in the
 * same way.
 */
export function SubagentConversation({
	ancestors,
	focusRequest,
	hoverless,
	main,
	open,
	opened: { asked, conversation, feed, keep, link: shown, origin },
	ports,
	reveal,
	subagents,
}: SubagentConversationProps): ReactNode {
	const own = useOpenedSubagent(conversation, feed, subagents);
	const { close, open: openOwn } = own;
	const viewPorts = useConversationPorts({ conversation, feed, open: openOwn, ports, subagents });
	const path = useMemo(
		() => [...ancestors, { back: close, name: origin.name }],
		[ancestors, close, origin.name],
	);
	const trail = useMemo<ConversationTrail>(
		() => ({
			ancestors,
			name: origin.name,
			reveal,
			siblings: origin.siblings,
			stepId: origin.itemId,
			switchTo: ({ link, name, stepId }) => {
				if (link !== null) open(link, { ...origin, itemId: stepId, name });
			},
		}),
		[ancestors, open, origin, reveal],
	);
	const viewFeed = useMemo(() => withMainRequests(feed, main, shown), [feed, main, shown]);
	if (own.arriving) return null;
	if (own.opened !== null) {
		return (
			<SubagentConversation
				key={own.opened.link.id}
				ancestors={path}
				focusRequest={focusRequest}
				hoverless={hoverless}
				main={main}
				open={openOwn}
				opened={own.opened}
				ports={ports}
				reveal={reveal}
				subagents={subagents}
			/>
		);
	}
	return (
		<AgentConversationView
			feed={viewFeed}
			focusRequest={focusRequest ?? (asked ? OPENED : null)}
			hoverless={hoverless}
			keep={keep}
			ports={viewPorts}
			revealRequest={own.returned}
			showInternalSteps={false}
			trail={trail}
		/>
	);
}
