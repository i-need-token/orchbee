import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	agentConversationComposerMessages,
	agentConversationNavigationMessages,
	useOrchbeeIntl,
	type MessageDescriptor,
} from '@orchbee/i18n';
import { useMemo, useRef, useState } from 'react';

import { agentAway } from '../../../../agent-conversation-policy';
import type {
	ConversationActionResult,
	ConversationActions,
	ConversationEarlierList,
	ConversationHindrance,
	ConversationSnapshot,
	ConversationWay,
} from '../../../agent-conversation-view-ports';
import type {
	ConversationEarlierListing,
	ConversationSwitches,
} from '../types/conversation-switches';
import { agentName } from '../utils/agentName';

type Way = 'copy' | 'fresh' | 'previous' | 'reopen' | 'resume';

/** One of the ways while the Agent takes it. */
interface Going {
	/** Whether the Agent had exited, so that it starts again on this way. */
	readonly starts: boolean;
	readonly way: Way;
}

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
 * What the Agent still does here that leaving would take from it, or that it only starts, for the
 * first time or again; null where it is free to go, as one that exited is.
 */
function heldBy({
	activity,
	awaited,
	background,
	queue,
	start,
}: ConversationSnapshot): Hold | null {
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
	if ((start?.progress ?? awaited ?? null) !== null) {
		return { said: agentConversationComposerMessages.startStarting };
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
	const away = agentAway(activity?.state ?? null);
	const [going, setGoing] = useState<Going | null>(null);
	const [listing, setListing] = useState(false);
	const failure = useMemoizedFn((way: Way): string =>
		intl.formatMessage(way === 'reopen' && empty ? messages.openAgentAgainFailed : FAILURES[way], {
			agent,
		}),
	);
	const take = useMemoizedFn(
		(way: Way, act: () => Promise<ConversationActionResult>, refused?: () => void) => {
			if (going !== null) return;
			setGoing({ starts: away, way });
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
	const ended = activity?.state === 'ended';
	const opens = activity?.state === 'opening';
	const holding = heldBy(snapshot);
	const held = holding === null ? null : intl.formatMessage(holding.said, { agent });
	const cause = holding?.cause;
	const current = conversation.id;
	const { earlierConversations } = actions;
	// The Agent and folder whose conversations they are, which a new conversation can change.
	const whose = `${conversation.source}\n${conversation.workspace ?? ''}`;
	const lastListed = useRef<{ list: ConversationEarlierList; whose: string } | null>(null);
	const last = useMemoizedFn(() =>
		lastListed.current?.whose === whose ? lastListed.current.list : null,
	);
	const load = useMemoizedFn(async () => {
		const list = (await earlierConversations?.()) ?? null;
		if (list !== null) lastListed.current = { list, whose };
		return list;
	});
	const lists = earlierConversations !== undefined;
	return useMemo(() => {
		const underWay =
			going === null
				? null
				: intl.formatMessage(
						going.starts ? agentConversationComposerMessages.startStarting : messages.switching,
						{ agent },
					);
		const switching = opens ? null : underWay;
		const { reopen, resumeConversation, showConversation } = actions;
		const listed: ConversationEarlierListing | null =
			lists && resumeConversation !== undefined
				? {
						current,
						held: switching ?? held,
						last,
						load,
						pick: (conversationId) => {
							setListing(false);
							take('resume', () => resumeConversation(conversationId));
						},
					}
				: null;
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
				underWay: going?.way === way,
			};
		};
		return {
			copy: empty ? null : wayBy('copy', actions.copyConversation, null),
			earlier:
				listed === null
					? null
					: {
							held: listed.held,
							take: () => setListing(true),
							underWay: going?.way === 'resume',
						},
			fresh: wayBy(
				'fresh',
				actions.newConversation,
				empty ? intl.formatMessage(messages.switchAlreadyNew) : null,
			),
			listing: listed,
			picker: listed !== null && listing ? { ...listed, close: () => setListing(false) } : null,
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
				ended && reopen !== undefined
					? {
							held: switching ?? held,
							label: intl.formatMessage(
								empty ? messages.openAgentAgain : messages.continueConversation,
								{ agent },
							),
							take: (refused) => take('reopen', reopen, refused),
							underWay: going?.way === 'reopen',
						}
					: null,
			// On the way on with this one, what the person writes is for this one still.
			underWay: going?.way === 'reopen' ? null : underWay,
		};
	}, [
		actions,
		agent,
		cause,
		current,
		empty,
		ended,
		failed,
		failure,
		going,
		held,
		intl,
		last,
		listing,
		lists,
		load,
		opens,
		take,
	]);
}
