import { useMemoizedFn } from '@orchbee/foundation/react';
import { useEffect, useState } from 'react';

import type {
	AgentConversation,
	ConversationLink,
	ConversationSubagentState,
} from '../../../../agent-conversation-model';
import { subagentSiblings, type SubagentSibling } from '../../../../agent-conversation-policy';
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
	readonly link: ConversationLink;
	readonly origin: ConversationOrigin;
}

/** A subagent's conversation as read so far, which shows in the place of the one it was opened from. */
export interface OpenedSubagent extends SubagentRequest {
	readonly conversation: LiveConversation;
	readonly feed: LiveConversationFeed;
}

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
 * The conversation of a subagent the person opened from its card in the `main` conversation, read
 * from its own record only while it is open. It shows once its record's first part is read, and what
 * showed before stays until then. Which subagents were started with it and what they do come from the
 * main conversation, which goes on being read, and so does whether it goes on, until its own record
 * says that it stopped. One whose record cannot be read closes; `returned` asks the main conversation
 * to show the card again once it takes its place back.
 */
export function useOpenedSubagent(
	main: LiveConversationFeed,
	subagents: LiveSubagentRecords,
): {
	readonly opened: OpenedSubagent | null;
	readonly returned: ConversationRevealRequest | null;
	readonly open: (link: ConversationLink, origin: ConversationOrigin) => void;
	readonly close: () => void;
} {
	const [request, setRequest] = useState<SubagentRequest | null>(null);
	const [opened, setOpened] = useState<OpenedSubagent | null>(null);
	const [returned, setReturned] = useState<ConversationRevealRequest | null>(null);
	const open = useMemoizedFn((link: ConversationLink, origin: ConversationOrigin) =>
		setRequest({ link, origin }),
	);
	const close = useMemoizedFn(() => {
		if (request !== null && opened !== null) {
			const { itemId } = request.origin;
			setReturned((last) => ({
				serial: (last?.serial ?? 0) + 1,
				target: { itemId, kind: 'item' },
			}));
		}
		setRequest(null);
		setOpened(null);
	});
	useEffect(() => {
		if (request === null) return;
		const { link } = request;
		const { itemId } = request.origin;
		let { origin } = request;
		let shown: Pick<OpenedSubagent, 'conversation' | 'feed'> | null = null;
		let stopFeed: (() => void) | null = null;
		const show = (): void => {
			if (shown === null) return;
			const card = cardOf(main.current().conversation, itemId);
			const state = stateOf(shown.feed.current().conversation, card?.state ?? 'unknown');
			shown.conversation.setActivity(ACTIVITIES[state]);
			const siblings = card?.siblings.map((one) =>
				one.stepId === itemId ? { ...one, state } : one,
			);
			if (siblings !== undefined && !sameSiblings(origin.siblings, siblings)) {
				origin = { ...origin, siblings };
			}
			const next = { ...shown, link, origin };
			setOpened((current) =>
				current?.feed === next.feed && current.origin === next.origin ? current : next,
			);
		};
		const stopReading = readSubagent(
			{ link, main, opened: true, subagents },
			{
				shown: (conversation, feed) => {
					if (feed !== shown?.feed) {
						stopFeed?.();
						stopFeed = feed.subscribe(show);
					}
					shown = { conversation, feed };
					show();
				},
				unreadable: close,
			},
		);
		const stopMain = main.subscribe(show);
		return () => {
			stopMain();
			stopFeed?.();
			stopReading();
		};
	}, [close, main, request, subagents]);
	return { close, open, opened, returned };
}
