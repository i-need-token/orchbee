import {
	agentConversationComposerMessages,
	useOrchbeeIntl,
	type IntlShape,
	type MessageDescriptor,
} from '@orchbee/i18n';
import { useMemo, type ReactNode } from 'react';

import type { ConversationSuggestion } from '../../../agent-conversation-model';
import {
	AgentConversationView,
	type ConversationActionResult,
	type ConversationActions,
	type ConversationFeed,
} from '../../../agent-conversation-view';
import type {
	AgentConversationLiveProps,
	LiveActResult,
	LiveAnswerResult,
	LiveConversationDraft,
	LiveConversationFeed,
	LiveFileFinder,
	LiveFileMatch,
	LiveInterfaceRefusal,
	LiveTerminalActions,
} from '../../agent-conversation-live-contract';
import { SubagentConversation } from './components/subagent-conversation/SubagentConversation';
import { useConversationPorts } from './hooks/useConversationPorts';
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
	'turn-running': messages.refusedTurnRunning,
	unavailable: messages.refusedUnreachable,
	'unknown-screen': messages.refusedUnknownScreen,
	unsendable: messages.refusedUnsendable,
	unsupported: messages.refusedUnsupported,
};

/** What the conversation shows in its own place of what the Agent draws itself, for the person. */
interface InPlaceWays {
	readonly findFiles: LiveFileFinder | null;
	readonly showModels: (() => void) | null;
	readonly showScreen: (() => void) | null;
	readonly typeInPlace: (() => void) | null;
}

/** A file or folder the person can name after `@`, as the Agent reads it. */
function fileSuggestion({ kind, path }: LiveFileMatch): ConversationSuggestion {
	return {
		description: null,
		group: null,
		hint: null,
		id: `${kind}:${path}`,
		insert: `@${path}`,
		kind,
		name: path,
	};
}

/** The files after `@`, which arrive at once, in one batch; nothing else is suggested from here. */
function fileSuggestions(findFiles: LiveFileFinder): ConversationActions['suggest'] {
	return (trigger, query, receive) => {
		const stop = new AbortController();
		const answer = (found: readonly LiveFileMatch[] | null): void => {
			if (!stop.signal.aborted) {
				receive({ more: false, suggestions: (found ?? []).map(fileSuggestion) });
			}
		};
		if (trigger === '@') {
			findFiles(query, stop.signal).then(answer, () => answer(null));
		} else {
			answer(null);
		}
		return () => stop.abort();
	};
}

/**
 * The view's actions for a conversation whose Agent takes them through its terminal, each refusal in
 * plain words. A screen Orchbee cannot read shows in the conversation's own place for what the Agent
 * draws, where the person deals with it; an answer whose effect never showed stays unconfirmed, never
 * tried again. The input box's draft stays with the conversation while it does not show, until it is
 * sent.
 */
function terminalActions(
	intl: IntlShape,
	feed: LiveConversationFeed,
	terminal: LiveTerminalActions,
	draft: LiveConversationDraft,
	previous: string | null,
	{ findFiles, showModels, showScreen, typeInPlace }: InPlaceWays,
): Partial<ConversationActions> {
	const refusal = (reason: LiveInterfaceRefusal): string => {
		if (reason === 'unknown-screen') showScreen?.();
		return intl.formatMessage(REFUSALS[reason]);
	};
	const acted = (result: LiveActResult): ConversationActionResult =>
		result.kind === 'done' ? DONE : { kind: 'failed', reason: refusal(result.reason) };
	const answered = (result: LiveAnswerResult): AnswerResult =>
		result.kind === 'unconfirmed' ? UNCONFIRMED : acted(result);
	return {
		answer: async (answer) => answered(await terminal.answer(answer)),
		closeControl: async (controlId) => acted(await terminal.closeControl(controlId)),
		compact: async () => {
			const result = await terminal.compact();
			switch (result.kind) {
				case 'done':
					return DONE;
				case 'not-started':
					return { kind: 'failed', reason: intl.formatMessage(messages.compactNothing) };
				case 'refused':
					return { kind: 'failed', reason: refusal(result.reason) };
			}
		},
		dismiss: async (requestId) => answered(await terminal.dismiss(requestId)),
		newConversation: async () => acted(await terminal.newConversation()),
		openControl: async (controlId) => acted(await terminal.openControl(controlId)),
		...(showModels === null
			? {}
			: {
					openControlInPlace: () => {
						// What the Agent's list has open for a menu here goes on where it draws it.
						terminal.leaveControl();
						showModels();
					},
				}),
		// The Agent's list of its conversations shows only where the conversation shows what it draws.
		...(showScreen === null
			? {}
			: { openConversations: async () => acted(await terminal.openConversations()) }),
		...(previous === null
			? {}
			: { previousConversation: async () => acted(await terminal.resume(previous)) }),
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
		sendQueuedNow: async (messageId) => acted(await terminal.sendQueuedNow(messageId)),
		setControl: async (controlId, optionId) => {
			const result = await terminal.setControl(controlId, optionId);
			switch (result.kind) {
				case 'done':
				case 'not-offered':
					return result;
				case 'refused':
					return { kind: 'failed', reason: refusal(result.reason) };
				case 'stopped':
					return { ...result, reason: refusal(result.reason) };
			}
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
		...(findFiles === null ? {} : { suggest: fileSuggestions(findFiles) }),
		...(typeInPlace === null ? {} : { typeInPlace }),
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
 * A subagent's card shows the last steps of its own conversation and opens it in the main one's place,
 * with the way back to the main conversation, which then shows the card again.
 */
export function AgentConversationLive({
	conversation,
	draft,
	feed,
	findFiles,
	focusRequest,
	hoverless,
	input,
	island,
	ports,
	previous,
	showModels,
	showScreen,
	subagents,
	typeInPlace,
}: AgentConversationLiveProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { close, open, opened, returned } = useOpenedSubagent(feed, subagents);
	const viewPorts = useConversationPorts({ conversation, feed, open, ports, subagents });
	const ancestors = useMemo(() => [{ back: close, name: null }], [close]);
	const { terminal } = feed;
	const viewFeed = useMemo<ConversationFeed>(
		() =>
			terminal === null
				? feed
				: {
						actions: terminalActions(intl, feed, terminal, draft, previous, {
							findFiles,
							showModels,
							showScreen,
							typeInPlace,
						}),
						current: feed.current,
						now: feed.now,
						subscribe: feed.subscribe,
					},
		[draft, feed, findFiles, intl, previous, showModels, showScreen, terminal, typeInPlace],
	);
	if (opened !== null) {
		return (
			<SubagentConversation
				key={opened.link.id}
				ancestors={ancestors}
				focusRequest={focusRequest}
				hoverless={hoverless}
				island={island}
				open={open}
				opened={opened}
				ports={ports}
				subagents={subagents}
			/>
		);
	}
	return (
		<AgentConversationView
			key='main'
			feed={viewFeed}
			focusRequest={focusRequest}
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
