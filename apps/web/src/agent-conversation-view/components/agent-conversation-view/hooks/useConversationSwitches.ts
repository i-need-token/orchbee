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
	ConversationHindrance,
	ConversationSnapshot,
	ConversationWay,
} from '../../../agent-conversation-view-ports';
import type { ConversationSwitches } from '../types/conversation-switches';

type Way = 'fresh' | 'previous' | 'resume';

const messages = agentConversationNavigationMessages;
const FAILURES: Readonly<Record<Way, MessageDescriptor>> = {
	fresh: messages.newConversationFailed,
	previous: messages.previousConversationFailed,
	resume: messages.resumeConversationFailed,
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
 * does something here. The view goes with the conversation once the Agent is in another, and `failed`
 * says what did not work. An earlier conversation is picked from the view's own list of them, where
 * they can be listed; the Agent's own list never shows, and the view's opens in its place when the
 * Agent's opens but for a switch of the view's own.
 */
export function useConversationSwitches(
	actions: Partial<ConversationActions>,
	snapshot: ConversationSnapshot,
	failed: (said: string, reason: string | null, cause?: ConversationHindrance) => void,
): ConversationSwitches {
	const intl = useOrchbeeIntl();
	const [going, setGoing] = useState<Way | null>(null);
	const [listing, setListing] = useState(false);
	// A resume of the view's own passes through the Agent's list, which then stays the Agent's.
	const agentList = snapshot.agentListOpen === true;
	const [agentListSeen, setAgentListSeen] = useState(false);
	if (agentList !== agentListSeen) {
		setAgentListSeen(agentList);
		const listable =
			actions.earlierConversations !== undefined && actions.resumeConversation !== undefined;
		if (agentList && listable && going === null) setListing(true);
	}
	const take = useMemoizedFn(
		(way: Way, act: () => Promise<ConversationActionResult>, refused?: () => void) => {
			if (going !== null) return;
			setGoing(way);
			const settle = (result: ConversationActionResult): void => {
				setGoing(null);
				if (result.kind === 'done') return;
				refused?.();
				failed(intl.formatMessage(FAILURES[way]), result.reason, result.cause);
			};
			act()
				.then(settle)
				.catch(() => settle({ kind: 'failed', reason: null }));
		},
	);
	const holding = heldBy(snapshot);
	const held = holding === null ? null : intl.formatMessage(holding);
	const empty = snapshot.conversation.entries.length === 0 && snapshot.placeholderHeight === null;
	const current = snapshot.conversation.id;
	return useMemo(() => {
		const switching = going === null ? null : intl.formatMessage(messages.switching);
		const { earlierConversations, resumeConversation } = actions;
		const lists = earlierConversations !== undefined && resumeConversation !== undefined;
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
			earlier: lists
				? {
						held: switching ?? held,
						take: () => setListing(true),
						underWay: going === 'resume',
					}
				: null,
			fresh: wayBy(
				'fresh',
				actions.newConversation,
				empty ? intl.formatMessage(messages.switchAlreadyNew) : null,
			),
			picker:
				lists && listing
					? {
							close: () => setListing(false),
							current,
							held: switching ?? held,
							load: earlierConversations,
							pick: (conversationId) => {
								setListing(false);
								take('resume', () => resumeConversation(conversationId));
							},
						}
					: null,
			previous: wayBy('previous', actions.previousConversation, null),
			underWay: going !== null,
		};
	}, [actions, current, empty, going, held, intl, listing, take]);
}
