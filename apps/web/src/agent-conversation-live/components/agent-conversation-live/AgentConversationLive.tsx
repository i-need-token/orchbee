import { agentConversationComposerMessages, useOrchbeeIntl, type IntlShape } from '@orchbee/i18n';
import { useMemo, type ReactNode } from 'react';

import {
	AgentConversationView,
	agentName,
	type ConversationActionResult,
	type ConversationActions,
	type ConversationFeed,
	type ConversationHindrance,
} from '../../../agent-conversation-view';
import type {
	AgentConversationLiveProps,
	LiveActResult,
	LiveAnswerResult,
	LiveCommandList,
	LiveConversationDraft,
	LiveConversationFeed,
	LiveEarlierConversations,
	LiveFileFinder,
	LiveInterfaceRefusal,
	LiveTerminalActions,
} from '../../agent-conversation-live-contract';
import { refusalText } from '../../refusalText';
import { SubagentConversation } from './components/subagent-conversation/SubagentConversation';
import { useConversationPorts } from './hooks/useConversationPorts';
import { useOpenedSubagent } from './hooks/useOpenedSubagent';
import { neededCommandArgument } from './utils/agent-command-words';
import { conversationSuggestions } from './utils/conversationSuggestions';
import { quotedDraft } from './utils/quotedDraft';

const messages = agentConversationComposerMessages;
/** What became of an answer to a request, as the view takes it. */
type AnswerResult = Awaited<ReturnType<ConversationActions['answer']>>;
/** An action that did not happen, as the view takes it. */
type Refused = Extract<ConversationActionResult, { readonly kind: 'failed' }>;

const DONE: ConversationActionResult = { kind: 'done' };
const UNCONFIRMED: AnswerResult = { kind: 'unconfirmed' };
/** The refusals the Agent's own screen shows the reason for, which the person may ask to see. */
const SHOWN_ON_SCREEN: ReadonlySet<LiveInterfaceRefusal> = new Set([
	'draft-present',
	'unknown-screen',
]);
/** What the refusals for a reason that lasts name, which what says so then leaves with. */
const LASTING: ReadonlyMap<LiveInterfaceRefusal, ConversationHindrance> = new Map<
	LiveInterfaceRefusal,
	ConversationHindrance
>([
	['agent-gone', 'agent-gone'],
	['draft-present', 'agent-draft'],
	['turn-running', 'turn'],
	['unknown-screen', 'agent-screen'],
]);

/**
 * What the input box suggests from the Agent's folder and commands, and what the conversation shows
 * in its own place of what the Agent draws itself, for the person.
 */
interface InPlaceWays {
	readonly commands: LiveCommandList | null;
	readonly earlier: LiveEarlierConversations | null;
	readonly findFiles: LiveFileFinder | null;
	readonly showModels: (() => void) | null;
	readonly showScreen: (() => void) | null;
	readonly typeInPlace: (() => void) | null;
}

/**
 * The view's actions for a conversation whose Agent takes them through its terminal, each refusal in
 * plain words, with the way to see the Agent's screen where that shows why; the screen shows only
 * once the person asks. An answer whose effect never showed stays unconfirmed, never tried again. The
 * input box's draft stays with the conversation while it does not show, until it is sent.
 */
function terminalActions(
	intl: IntlShape,
	feed: LiveConversationFeed,
	terminal: LiveTerminalActions,
	draft: LiveConversationDraft,
	previous: string | null,
	{ commands, earlier, findFiles, showModels, showScreen, typeInPlace }: InPlaceWays,
): Partial<ConversationActions> {
	const suggest = conversationSuggestions(
		intl,
		() => feed.current().conversation,
		findFiles,
		commands,
	);
	// The Agent's name, which the words of what it did not do name it by.
	const agent = (): string => agentName(intl, feed.current().conversation.source);
	const refusal = (reason: LiveInterfaceRefusal): string => refusalText(intl, reason, agent());
	const screenOf = (reason: LiveInterfaceRefusal): (() => void) | undefined =>
		showScreen !== null && SHOWN_ON_SCREEN.has(reason) ? showScreen : undefined;
	/**
	 * What stood in the way where the reason names what lasts, as things stand when it did not
	 * happen: for a change of screen, a page of the Agent's own that asks nothing in its input box's
	 * place, or its own list of its earlier conversations, both of which take every key until they
	 * close.
	 */
	const causeOf = (reason: LiveInterfaceRefusal): ConversationHindrance | undefined => {
		if (reason !== 'state-changed') return LASTING.get(reason);
		if (feed.pageOpen()) return 'agent-page';
		return feed.current().agentListOpen === true ? 'agent-list' : undefined;
	};
	/**
	 * Why it did not happen, and what stood in the way where that lasts: a page is to close first, as
	 * the line above the input box offers once the page lasts.
	 */
	const refused = (reason: LiveInterfaceRefusal): Refused => {
		const cause = causeOf(reason);
		const said =
			cause === 'agent-page'
				? intl.formatMessage(messages.refusedPageOpen, { agent: agent() })
				: refusal(reason);
		return { cause, kind: 'failed', reason: said, showScreen: screenOf(reason) };
	};
	const acted = (result: LiveActResult): ConversationActionResult =>
		result.kind === 'done' ? DONE : refused(result.reason);
	const { cancelSideQuestion } = terminal;
	const answered = (result: LiveAnswerResult): AnswerResult =>
		result.kind === 'unconfirmed' ? UNCONFIRMED : acted(result);
	/**
	 * A message refused for text the Agent's own input box holds names that text, with the way to
	 * clear it, where the Session read the text whole and takes a clear.
	 */
	const sendRefused = (
		result: Extract<LiveActResult, { readonly kind: 'refused' }>,
	): ConversationActionResult => {
		const { draftText, reason } = result;
		const { clearInput } = terminal;
		if (reason !== 'draft-present' || typeof draftText !== 'string' || clearInput === null) {
			return refused(reason);
		}
		const clearDraft = async (): Promise<AnswerResult> => {
			const cleared = await clearInput(draftText);
			if (cleared.kind !== 'refused') return answered(cleared);
			// Keys someone typed there just now stopped it, and the next press may find them done; for
			// anything else, the Agent's screen shows what its input box holds.
			if (cleared.reason === 'person-typed') {
				return { clearDraft, kind: 'failed', reason: refusal(cleared.reason) };
			}
			return { ...refused(cleared.reason), showScreen: showScreen ?? undefined };
		};
		const quote = quotedDraft(draftText);
		return {
			cause: 'agent-draft',
			clearDraft,
			kind: 'failed',
			reason:
				quote === ''
					? refusal(reason)
					: intl.formatMessage(messages.refusedDraftNamed, { agent: agent(), draft: quote }),
			showScreen: screenOf(reason),
		};
	};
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
					return refused(result.reason);
			}
		},
		dismiss: async (requestId) => answered(await terminal.dismiss(requestId)),
		// The Agent's earlier conversations are picked from the view's own list of them, never its own.
		...(earlier === null
			? {}
			: {
					earlierConversations: earlier,
					resumeConversation: async (conversationId) =>
						acted(await terminal.resume(conversationId)),
				}),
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
		neededArgument: (command) =>
			neededCommandArgument(intl, feed.current().conversation.source, command),
		...(previous === null
			? {}
			: { previousConversation: async () => acted(await terminal.resume(previous)) }),
		readDraft: () => Promise.resolve(draft.read()),
		takeReturned: () => {
			const back = draft.takeReturned();
			if (back === null) return null;
			const { refusal: reason, text } = back;
			if (reason === null) return { reason: null, text, unsure: true };
			const { cause, reason: said, showScreen: shows } = refused(reason);
			return { cause, reason: said, showScreen: shows, text, unsure: false };
		},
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
					return sendRefused(result);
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
					return refused(result.reason);
				case 'stopped':
					return { ...result, reason: refusal(result.reason) };
			}
		},
		stop: async () => {
			const result = await terminal.stop();
			if (result.kind === 'done') return DONE;
			// The Agent offers no key to stop its turn while a message waits in its queue.
			const queued = result.reason === 'unsupported' && feed.current().queue.length > 0;
			if (queued) {
				return {
					cause: 'queue',
					kind: 'failed',
					reason: intl.formatMessage(messages.refusedStopQueued),
				};
			}
			return refused(result.reason);
		},
		...(suggest === undefined ? {} : { suggest }),
		...(typeInPlace === null ? {} : { typeInPlace }),
		...(showScreen === null ? {} : { showScreen }),
		...(cancelSideQuestion === null
			? {}
			: { cancelSideQuestion: async (questionId) => acted(await cancelSideQuestion(questionId)) }),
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
	commands,
	conversation,
	draft,
	earlier,
	feed,
	findFiles,
	focusRequest,
	hoverless,
	input,
	island,
	keep,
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
							commands,
							earlier,
							findFiles,
							showModels,
							showScreen,
							typeInPlace,
						}),
						current: feed.current,
						now: feed.now,
						subscribe: feed.subscribe,
					},
		[
			commands,
			draft,
			earlier,
			feed,
			findFiles,
			intl,
			previous,
			showModels,
			showScreen,
			terminal,
			typeInPlace,
		],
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
			keep={keep}
			ports={viewPorts}
			revealRequest={returned}
			showInternalSteps={false}
			trail={null}
		/>
	);
}
