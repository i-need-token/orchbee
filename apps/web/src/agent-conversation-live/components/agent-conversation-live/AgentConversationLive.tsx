import {
	agentConversationComposerMessages,
	useOrchbeeIntl,
	type IntlShape,
	type MessageDescriptor,
} from '@orchbee/i18n';
import { useMemo, type ReactNode } from 'react';

import {
	AgentConversationView,
	type AgentConversationViewPorts,
	type ConversationActionResult,
	type ConversationActions,
	type ConversationFeed,
	type ConversationTrail,
} from '../../../agent-conversation-view';
import type {
	AgentConversationLiveProps,
	LiveAnswerResult,
	LiveConversationDraft,
	LiveConversationFeed,
	LiveInterfaceRefusal,
	LiveTerminalActions,
} from '../../agent-conversation-live-contract';
import { readSubagent } from '../../readSubagent';
import { useOpenedSubagent } from './hooks/useOpenedSubagent';

const messages = agentConversationComposerMessages;
/** What became of an answer to a request, as the view takes it. */
type AnswerResult = Awaited<ReturnType<ConversationActions['answer']>>;

const DONE: ConversationActionResult = { kind: 'done' };
const UNCONFIRMED: AnswerResult = { kind: 'unconfirmed' };

const REFUSALS: Readonly<Record<LiveInterfaceRefusal, MessageDescriptor>> = {
	'agent-gone': messages.refusedAgentGone,
	busy: messages.refusedBusy,
	'draft-present': messages.refusedDraftPresent,
	'no-effect': messages.refusedNoEffect,
	'not-delivered': messages.refusedNotDelivered,
	'person-typed': messages.refusedPersonTyped,
	'state-changed': messages.refusedStateChanged,
	'terminal-changed': messages.refusedTerminalChanged,
	'too-long': messages.refusedTooLong,
	unavailable: messages.refusedUnreachable,
	'unknown-screen': messages.refusedUnknownScreen,
	unsendable: messages.refusedUnsendable,
	unsupported: messages.refusedUnsupported,
};

/** What the conversation does with the Agent's terminal for the person. */
interface TerminalWays {
	readonly showTerminal: (() => void) | null;
	readonly switchToTerminal: () => void;
	readonly typeInTerminal: (() => void) | null;
}

/**
 * The view's actions for a conversation whose Agent takes them through its terminal, each refusal in
 * plain words. A screen Orchbee cannot read shows the terminal inside the conversation, where the
 * person deals with it; an answer whose effect never showed stays unconfirmed, never tried again. The
 * input box's draft stays with the conversation while it does not show, until it is sent.
 */
function terminalActions(
	intl: IntlShape,
	feed: LiveConversationFeed,
	terminal: LiveTerminalActions,
	draft: LiveConversationDraft,
	{ showTerminal, switchToTerminal, typeInTerminal }: TerminalWays,
): Partial<ConversationActions> {
	const refusal = (reason: LiveInterfaceRefusal): string => {
		if (reason === 'unknown-screen') showTerminal?.();
		return intl.formatMessage(REFUSALS[reason]);
	};
	const answered = (result: LiveAnswerResult): AnswerResult => {
		if (result.kind === 'done') return DONE;
		return result.kind === 'unconfirmed'
			? UNCONFIRMED
			: { kind: 'failed', reason: refusal(result.reason) };
	};
	return {
		answer: async (answer) => answered(await terminal.answer(answer)),
		dismiss: async (requestId) => answered(await terminal.dismiss(requestId)),
		readDraft: () => Promise.resolve(draft.read()),
		send: async (message) => {
			// The input box puts a message that is not sent back into the draft.
			draft.write('');
			const result = await terminal.send(message);
			switch (result.kind) {
				case 'done':
					return DONE;
				case 'queued':
					return { kind: 'queued', reason: result.reason === null ? null : refusal(result.reason) };
				case 'refused':
					return { kind: 'failed', reason: refusal(result.reason) };
			}
		},
		sendQueuedNow: async (messageId) => {
			const result = await terminal.sendQueuedNow(messageId);
			return result.kind === 'done' ? DONE : { kind: 'failed', reason: refusal(result.reason) };
		},
		stop: async () => {
			const result = await terminal.stop();
			if (result.kind === 'done') return DONE;
			// The Agent offers no key to stop its turn while a message waits in its queue.
			const queued = result.reason === 'unsupported' && feed.current().queue.length > 0;
			return {
				kind: 'failed',
				reason: queued ? intl.formatMessage(messages.refusedStopQueued) : refusal(result.reason),
			};
		},
		switchToTerminal: () => {
			switchToTerminal();
			return Promise.resolve(DONE);
		},
		...(typeInTerminal === null ? {} : { typeInTerminal }),
		writeDraft: (text) => {
			draft.write(text);
			return Promise.resolve(DONE);
		},
	};
}

/**
 * A conversation read from its Agent's record as it grows, in the conversation view. Where the feed
 * acts through the Agent's terminal, the input box sends there; otherwise the conversation is only
 * read, so `input` takes the input box's place and the view offers nothing the Agent would take.
 *
 * Where the Session names a subagent's record, the subagent's card shows its last steps and opens its
 * conversation in the main one's place, with the way back to the main conversation, which then shows
 * the card again; it is only read, since the subagent takes its messages from the main Agent alone.
 */
export function AgentConversationLive({
	conversation,
	draft,
	feed,
	focusRequest,
	hoverless,
	input,
	island,
	ports,
	showTerminal,
	subagents,
	switchToTerminal,
	typeInTerminal,
}: AgentConversationLiveProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { close, open, opened, returned } = useOpenedSubagent(feed, subagents);
	// The view takes the same ports while the conversation shows.
	const viewPorts = useMemo<AgentConversationViewPorts>(
		() => ({
			...ports,
			canOpenConversation: (link) => subagents.names(link),
			followConversation: (link, read) =>
				readSubagent(feed, subagents, link, {
					shown: (_conversation, shown) => {
						const tell = (): void => read(shown.current().conversation);
						shown.subscribe(tell);
						tell();
					},
					unreadable: () => read(null),
				}),
			openConversation: open,
			readContent: conversation.readContent,
		}),
		[conversation, feed, open, ports, subagents],
	);
	const openedConversation = opened?.conversation ?? null;
	const subagentPorts = useMemo<AgentConversationViewPorts | null>(
		() =>
			openedConversation === null
				? null
				: {
						...ports,
						// The Session names the records only of the subagents the main conversation started.
						canOpenConversation: () => false,
						followConversation: () => () => undefined,
						openConversation: () => undefined,
						readContent: openedConversation.readContent,
					},
		[openedConversation, ports],
	);
	const trail = useMemo<ConversationTrail | null>(() => {
		if (opened === null) return null;
		const { origin } = opened;
		return {
			ancestors: [{ back: close, name: null }],
			name: origin.name,
			siblings: origin.siblings,
			stepId: origin.itemId,
			switchTo: ({ link, name, stepId }) => {
				if (link !== null) open(link, { ...origin, itemId: stepId, name });
			},
		};
	}, [close, open, opened]);
	const { terminal } = feed;
	const viewFeed = useMemo<ConversationFeed>(
		() =>
			terminal === null
				? feed
				: {
						actions: terminalActions(intl, feed, terminal, draft, {
							showTerminal,
							switchToTerminal,
							typeInTerminal,
						}),
						current: feed.current,
						now: feed.now,
						subscribe: feed.subscribe,
					},
		[draft, feed, intl, showTerminal, switchToTerminal, terminal, typeInTerminal],
	);
	// Each switch shows another view, whose first request for the keys takes them from the one before.
	if (opened !== null && subagentPorts !== null) {
		return (
			<AgentConversationView
				key={`subagent:${opened.link.id}`}
				feed={opened.feed}
				focusRequest={focusRequest + 1}
				hoverless={hoverless}
				island={island}
				ports={subagentPorts}
				revealRequest={null}
				showInternalSteps={false}
				trail={trail}
			/>
		);
	}
	return (
		<AgentConversationView
			key='main'
			feed={viewFeed}
			focusRequest={focusRequest + (returned?.serial ?? 0)}
			hoverless={hoverless}
			input={terminal === null ? input : undefined}
			island={island}
			ports={viewPorts}
			revealRequest={returned}
			showInternalSteps={false}
			trail={null}
		/>
	);
}
