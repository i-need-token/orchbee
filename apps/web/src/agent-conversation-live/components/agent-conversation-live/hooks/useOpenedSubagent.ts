import { useMemoizedFn } from '@orchbee/foundation/react';
import { useLayoutEffect, useState } from 'react';

import type {
	AgentConversation,
	ConversationLink,
	ConversationSubagentState,
} from '../../../../agent-conversation-model';
import {
	conversationWaits,
	subagentSiblings,
	type SubagentSibling,
} from '../../../../agent-conversation-policy';
import type {
	ConversationOrigin,
	ConversationRevealRequest,
} from '../../../../agent-conversation-view';
import type {
	LiveConversation,
	LiveConversationActivity,
	LiveConversationFeed,
	LiveSubagentRecords,
} from '../../../agent-conversation-live-contract';
import { readSubagent } from '../../../readSubagent';
import { recordedSubagentState } from '../../../recordedSubagentState';
import { SubagentViewKeep } from '../../../SubagentViewKeep';

/** Whether a subagent's last turn still goes on, by what it does. */
const ACTIVITIES: Readonly<Record<ConversationSubagentState, LiveConversationActivity>> = {
	failed: 'idle',
	finished: 'idle',
	idle: 'idle',
	running: 'working',
	starting: 'working',
	stopped: 'idle',
	unknown: 'unknown',
	waiting: 'waiting',
};

/** The subagent whose conversation the person asked for, and the card they asked from. */
interface SubagentRequest {
	/** Whether they asked in this view, rather than in the one before it. */
	readonly asked: boolean;
	readonly keep: SubagentViewKeep;
	readonly link: ConversationLink;
	readonly origin: ConversationOrigin;
}

/** A subagent's conversation as read so far, which shows in the place of the one it was opened from. */
export interface OpenedSubagent extends SubagentRequest {
	readonly conversation: LiveConversation;
	readonly feed: LiveConversationFeed;
}

/** All of a conversation, for what keeps it to cut down as much as it keeps. */
const WHOLE = { end: Number.POSITIVE_INFINITY, most: Number.POSITIVE_INFINITY };

/** The states a card leaves a subagent in that its own record may know better. */
const UNSETTLED: ReadonlySet<ConversationSubagentState> = new Set([
	'running',
	'starting',
	'unknown',
	'waiting',
]);

/**
 * What a subagent does, by its card's word where its own record does not know better: that it has
 * stopped, of which the conversation that started it may never be told, or that it works where the
 * card cannot say.
 */
function stateOf(
	own: AgentConversation,
	card: ConversationSubagentState,
): ConversationSubagentState {
	const recorded = recordedSubagentState(own);
	if (recorded === null || !UNSETTLED.has(card)) return card;
	return recorded === 'running' && card !== 'unknown' ? card : recorded;
}

/** What the main conversation says now of the subagent `stepId` started, and of those started with it. */
function cardOf(
	main: AgentConversation,
	stepId: string,
): {
	readonly siblings: readonly SubagentSibling[];
	readonly state: ConversationSubagentState;
} | null {
	for (const entry of main.entries) {
		if (entry.kind !== 'turn') continue;
		const step = entry.items.find(({ id }) => id === stepId);
		if (step?.kind !== 'tool' || step.subagent === null) continue;
		return { siblings: subagentSiblings(entry.items, stepId), state: step.subagent.state };
	}
	return null;
}

function sameSiblings(one: readonly SubagentSibling[], other: readonly SubagentSibling[]): boolean {
	return (
		one.length === other.length &&
		one.every((sibling, index) => {
			const beside = other[index];
			return (
				sibling.stepId === beside?.stepId &&
				sibling.name === beside.name &&
				sibling.state === beside.state &&
				sibling.link?.id === beside.link?.id
			);
		})
	);
}

/**
 * The conversation of a subagent the person opened from its card in the `main` conversation, whose
 * feed is `feed`, read from its own record only while it is open. It shows once its record's first
 * part is read, and what showed before stays until then. Which subagents were started with it and what
 * they do or wait on the person for come from the main conversation, which goes on being read, and so
 * does whether it goes on, until its own record says that it stopped. One whose record cannot be read
 * closes; `returned` asks the main conversation to show the card again once it takes its place back,
 * or the item it was closed for with `reveal`.
 *
 * One left open is open again in the next view of the main conversation, as it showed last, before
 * that is painted; nothing is to show while it is `arriving`.
 */
export function useOpenedSubagent(
	main: LiveConversation,
	feed: LiveConversationFeed,
	subagents: LiveSubagentRecords,
): {
	readonly arriving: boolean;
	readonly opened: OpenedSubagent | null;
	readonly returned: ConversationRevealRequest | null;
	readonly open: (link: ConversationLink, origin: ConversationOrigin) => void;
	readonly close: () => void;
	readonly reveal: (itemId: string) => void;
} {
	const [request, setRequest] = useState((): SubagentRequest | null =>
		main.opened === null ? null : { ...main.opened, asked: false },
	);
	const [arriving, setArriving] = useState(request !== null);
	const [opened, setOpened] = useState<OpenedSubagent | null>(null);
	const [returned, setReturned] = useState<ConversationRevealRequest | null>(null);
	const open = useMemoizedFn((link: ConversationLink, origin: ConversationOrigin) => {
		const keep = new SubagentViewKeep();
		main.setOpened({ keep, kept: null, link, live: null, origin });
		setRequest({ asked: true, keep, link, origin });
	});
	const leave = useMemoizedFn(() => {
		main.setOpened(null);
		setRequest(null);
		setOpened(null);
	});
	const reveal = useMemoizedFn((itemId: string) => {
		setReturned((last) => ({
			serial: (last?.serial ?? 0) + 1,
			target: { itemId, kind: 'item' },
		}));
		leave();
	});
	const close = useMemoizedFn(() => {
		if (request !== null && opened !== null) reveal(request.origin.itemId);
		else leave();
	});
	useLayoutEffect(() => {
		setArriving(false);
		if (request === null) return undefined;
		const { asked, keep, link } = request;
		const { itemId } = request.origin;
		let { origin } = request;
		// Another view of the main conversation, which this one takes over from, may read it still.
		const kept = main.opened?.live?.kept(WHOLE, keep.reads()) ?? main.opened?.kept ?? null;
		main.setOpened({ keep, kept: null, link, live: null, origin });
		let shown: Pick<OpenedSubagent, 'conversation' | 'feed'> | null = null;
		let stopFeed: (() => void) | null = null;
		const show = (): void => {
			if (shown === null) return;
			const { conversation, pending } = feed.current();
			const card = cardOf(conversation, itemId);
			const { subagents: asking } = conversationWaits(pending);
			const own = stateOf(shown.feed.current().conversation, card?.state ?? 'unknown');
			const siblings = card?.siblings.map((one): SubagentSibling => {
				if (asking.has(one.stepId)) return { ...one, state: 'waiting' };
				return one.stepId === itemId ? { ...one, state: own } : one;
			});
			shown.conversation.setActivity(ACTIVITIES[asking.has(itemId) ? 'waiting' : own]);
			if (siblings !== undefined && !sameSiblings(origin.siblings, siblings)) {
				origin = { ...origin, siblings };
			}
			const next = { ...shown, asked, keep, link, origin };
			setOpened((current) =>
				current?.feed === next.feed && current.origin === next.origin ? current : next,
			);
		};
		const stopReading = readSubagent(
			{
				kept,
				link,
				main: feed,
				opened: true,
				reader: main.reader,
				subagents,
			},
			{
				shown: (conversation, own) => {
					if (own !== shown?.feed) {
						stopFeed?.();
						stopFeed = own.subscribe(show);
						main.setOpened({ keep, kept: null, link, live: conversation, origin });
					}
					shown = { conversation, feed: own };
					show();
				},
				unreadable: close,
			},
		);
		const stopMain = feed.subscribe(show);
		return () => {
			stopMain();
			stopFeed?.();
			const read = shown?.conversation ?? null;
			if (read !== null && main.opened?.live === read) {
				const left = read.kept(WHOLE, keep.reads());
				main.setOpened({ keep, kept: left, link, live: null, origin });
			}
			stopReading();
		};
	}, [close, feed, main, request, subagents]);
	return { arriving, close, open, opened, returned, reveal };
}
