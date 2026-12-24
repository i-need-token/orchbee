import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	agentConversationComposerMessages,
	agentConversationNavigationMessages,
	useOrchbeeIntl,
	type MessageDescriptor,
} from '@orchbee/i18n';
import { useMemo, useState } from 'react';

import { agentAway } from '../../../../agent-conversation-policy';
import type {
	ConversationActionResult,
	ConversationActions,
	ConversationHindrance,
	ConversationSnapshot,
	ConversationWay,
} from '../../../agent-conversation-view-ports';
import type { ConversationSwitches } from '../types/conversation-switches';
import { agentName } from '../utils/agentName';

type Way = 'copy' | 'fresh' | 'previous' | 'reopen' | 'resume';

const messages = agentConversationNavigationMessages;
const FAILURES: Readonly<Record<Way, MessageDescriptor>> = {
	copy: messages.copyConversationFailed,
	fresh: messages.newConversationFailed,
	previous: messages.previousConversationFailed,
	reopen: messages.continueConversationFailed,
	resume: messages.resumeConversationFailed,
};

/** Why the person cannot go now, with what the composer watches for to take a note of it away. */
interface Hold {
	readonly cause?: ConversationHindrance;
	readonly said: MessageDescriptor;
}

/**
 * What the Agent still does here that leaving would take from it, or that it only starts again; null
 * where it is free to go, as one that exited is.
 */
function heldBy({ activity, background, queue }: ConversationSnapshot): Hold | null {
	switch (activity?.state) {
		case 'ended':
			return null;
		case 'opening':
			return { said: agentConversationComposerMessages.startStarting };
		case 'waiting':
		case 'working':
			return { cause: 'turn', said: messages.switchAfterTurn };
		case 'awaiting-command':
			return { cause: 'turn', said: messages.switchAfterCommand };
		case 'disconnected':
		case 'idle':
		case 'unknown':
		case undefined:
			break;
	}
	if (queue.length > 0) return { said: messages.switchAfterQueue };
	const subagents = background.some(
		({ kind, state }) => kind === 'subagent' && state !== 'unknown',
	);
	return subagents ? { said: messages.switchAfterSubagents } : null;
}

/**
 * The ways to another conversation of the same Agent, one at a time, each held while the Agent still
 * does something here, and the way on with this one once the Agent exited. The view goes with the
 * conversation once the Agent is in another, and `failed` says what did not work. An earlier
 * conversation is picked from the view's own list of them, where they can be listed.
 */
export function useConversationSwitches(
	actions: Partial<ConversationActions>,
	snapshot: ConversationSnapshot,
	failed: (said: string, reason: string | null, cause?: ConversationHindrance) => void,
): ConversationSwitches {
	const intl = useOrchbeeIntl();
	const { activity, conversation } = snapshot;
	const agent = agentName(intl, conversation.source);
	const empty = conversation.entries.length === 0 && snapshot.placeholderHeight === null;
	const [going, setGoing] = useState<Way | null>(null);
	const [listing, setListing] = useState(false);
	const failure = useMemoizedFn((way: Way): string =>
		intl.formatMessage(way === 'reopen' && empty ? messages.openAgentAgainFailed : FAILURES[way], {
			agent,
		}),
	);
	const take = useMemoizedFn(
		(way: Way, act: () => Promise<ConversationActionResult>, refused?: () => void) => {
			if (going !== null) return;
			setGoing(way);
			const settle = (result: ConversationActionResult): void => {
				setGoing(null);
				if (result.kind === 'done') return;
				refused?.();
				failed(failure(way), result.reason, result.cause);
			};
			act()
				.then(settle)
				.catch(() => settle({ kind: 'failed', reason: null }));
		},
	);
	const away = agentAway(activity?.state ?? null);
	const opens = activity?.state === 'opening';
	const holding = heldBy(snapshot);
	const held = holding === null ? null : intl.formatMessage(holding.said, { agent });
	const cause = holding?.cause;
	const current = conversation.id;
	return useMemo(() => {
		const switching = going === null || opens ? null : intl.formatMessage(messages.switching);
		const { earlierConversations, reopen, resumeConversation, showConversation } = actions;
		const lists = earlierConversations !== undefined && resumeConversation !== undefined;
		const wayBy = (
			way: Way,
			act: (() => Promise<ConversationActionResult>) | undefined,
			needless: string | null,
		): ConversationWay | null => {
			if (act === undefined) return null;
			const holds = switching ?? held ?? needless;
			return {
				held: holds,
				take: (refused) => {
					if (holds === null) take(way, act, refused);
					else if (switching === null) failed(failure(way), holds, cause);
				},
				underWay: going === way,
			};
		};
		return {
			copy: empty ? null : wayBy('copy', actions.copyConversation, null),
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
			goTo: (conversationId) => {
				if (resumeConversation === undefined) return;
				if (going !== null) {
					failed(failure('previous'), switching ?? held, cause);
					return;
				}
				// Where another terminal has it open, going there leaves this Agent to its work.
				take('previous', async () => {
					if ((await showConversation?.(conversationId)) === true) return { kind: 'done' };
					return held === null
						? resumeConversation(conversationId)
						: { cause, kind: 'failed', reason: held };
				});
			},
			previous: wayBy('previous', actions.previousConversation, null),
			reopen:
				away && reopen !== undefined
					? {
							held: switching ?? held,
							label: intl.formatMessage(
								empty ? messages.openAgentAgain : messages.continueConversation,
								{ agent },
							),
							take: (refused) => take('reopen', reopen, refused),
							underWay: opens && (going === null || going === 'reopen'),
						}
					: null,
			underWay: going !== null,
		};
	}, [
		actions,
		agent,
		away,
		cause,
		current,
		empty,
		failed,
		failure,
		going,
		held,
		intl,
		listing,
		opens,
		take,
	]);
}
