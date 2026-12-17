import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	agentConversationNavigationMessages,
	useOrchbeeIntl,
	type MessageDescriptor,
} from '@orchbee/i18n';
import { useMemo, useState } from 'react';

import type {
	ConversationActionResult,
	ConversationActions,
	ConversationSnapshot,
} from '../../../agent-conversation-view-ports';
import type { ConversationSwitches, ConversationWay } from '../types/conversation-switches';

type Way = 'earlier' | 'fresh' | 'previous';

const messages = agentConversationNavigationMessages;
const FAILURES: Readonly<Record<Way, MessageDescriptor>> = {
	earlier: messages.earlierConversationFailed,
	fresh: messages.newConversationFailed,
	previous: messages.previousConversationFailed,
};

/** What the Agent still does here that leaving would take from it; null where it is free to go. */
function heldBy({ activity, background, queue }: ConversationSnapshot): MessageDescriptor | null {
	if (activity?.state === 'working' || activity?.state === 'waiting') {
		return messages.switchAfterTurn;
	}
	if (queue.length > 0) return messages.switchAfterQueue;
	const subagents = background.some(
		({ kind, state }) => kind === 'subagent' && state !== 'unknown',
	);
	return subagents ? messages.switchAfterSubagents : null;
}

/**
 * The ways to another conversation of the same Agent, one at a time, each held while the Agent still
 * does something here. The view goes with the conversation once the Agent is in another; `picking` is
 * whether the Agent's list of them is open, and `failed` says what did not work.
 */
export function useConversationSwitches(
	actions: Partial<ConversationActions>,
	snapshot: ConversationSnapshot,
	picking: boolean,
	failed: (said: string, reason: string | null) => void,
): ConversationSwitches {
	const intl = useOrchbeeIntl();
	const [taking, setTaking] = useState<Way | null>(null);
	const going = taking ?? (picking ? 'earlier' : null);
	const take = useMemoizedFn(
		(way: Way, act: () => Promise<ConversationActionResult>, refused?: () => void) => {
			if (going !== null) return;
			setTaking(way);
			const settle = (result: ConversationActionResult): void => {
				setTaking(null);
				if (result.kind === 'done') return;
				refused?.();
				failed(intl.formatMessage(FAILURES[way]), result.reason);
			};
			act()
				.then(settle)
				.catch(() => settle({ kind: 'failed', reason: null }));
		},
	);
	const holding = heldBy(snapshot);
	const held = holding === null ? null : intl.formatMessage(holding);
	const empty = snapshot.conversation.entries.length === 0 && snapshot.placeholderHeight === null;
	return useMemo(() => {
		const switching = going === null ? null : intl.formatMessage(messages.switching);
		const wayBy = (
			way: Way,
			act: (() => Promise<ConversationActionResult>) | undefined,
			needless: string | null,
		): ConversationWay | null =>
			act === undefined
				? null
				: {
						held: switching ?? held ?? needless,
						take: (refused) => take(way, act, refused),
						underWay: going === way,
					};
		return {
			earlier: wayBy('earlier', actions.openConversations, null),
			fresh: wayBy(
				'fresh',
				actions.newConversation,
				empty ? intl.formatMessage(messages.switchAlreadyNew) : null,
			),
			previous: wayBy('previous', actions.previousConversation, null),
			underWay: going !== null,
		};
	}, [actions, empty, going, held, intl, take]);
}
