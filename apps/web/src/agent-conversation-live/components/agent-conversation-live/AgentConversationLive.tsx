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
	LiveFileStore,
	LiveTerminalActions,
} from '../../agent-conversation-live-contract';
import type { LiveInterfaceRefusal } from '../../live-interface-contract';
import { refusalText } from '../../refusalText';
import { SubagentConversation } from './components/subagent-conversation/SubagentConversation';
import { useConversationPorts } from './hooks/useConversationPorts';
import { useOpenedSubagent } from './hooks/useOpenedSubagent';
import { commandTime, neededCommandArgument } from './utils/agent-command-words';
import { conversationAttach } from './utils/conversationAttach';
import { conversationSuggestions } from './utils/conversationSuggestions';

const messages = agentConversationComposerMessages;
/** What became of an answer to a request, as the view takes it. */
type AnswerResult = Awaited<ReturnType<ConversationActions['answer']>>;
/** An action that did not happen, as the view takes it. */
type Refused = Extract<ConversationActionResult, { readonly kind: 'failed' }>;

const DONE: ConversationActionResult = { kind: 'done' };
const UNCONFIRMED: AnswerResult = { kind: 'unconfirmed' };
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
 * What the input box suggests from the Agent's folder and commands, its earlier conversations, and
 * where the files the person adds go.
 */
interface Sources {
	readonly commands: LiveCommandList | null;
	readonly earlier: LiveEarlierConversations | null;
	readonly findFiles: LiveFileFinder | null;
	readonly storeFile: LiveFileStore | null;
}

/**
 * The view's actions for a conversation whose Agent takes them through its terminal, each refusal in
 * plain words. An answer whose effect never showed stays unconfirmed, never tried again. The input
 * box's draft stays with the conversation while it does not show, until it is sent.
 */
function terminalActions(
	intl: IntlShape,
	feed: LiveConversationFeed,
	terminal: LiveTerminalActions,
	draft: LiveConversationDraft,
	previous: string | null,
	{ commands, earlier, findFiles, storeFile }: Sources,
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
	const refused = (reason: LiveInterfaceRefusal): Refused => ({
		cause: LASTING.get(reason),
		kind: 'failed',
		reason: refusal(reason),
	});
	const acted = (result: LiveActResult): ConversationActionResult =>
		result.kind === 'done' ? DONE : refused(result.reason);
	const { cancelSideQuestion } = terminal;
	const answered = (result: LiveAnswerResult): AnswerResult =>
		result.kind === 'unconfirmed' ? UNCONFIRMED : acted(result);
	/**
	 * A message refused for text the Agent's own input box holds, which comes back whole for any other
	 * and only in part for this one, offers to discard it.
	 */
	const sendRefused = (reason: LiveInterfaceRefusal): ConversationActionResult =>
		reason === 'draft-present'
			? { ...refused(reason), clearDraft: async () => answered(await terminal.clearInput()) }
			: refused(reason);
	return {
		actOnPage: async (step) => answered(await terminal.actOnPage(step)),
		answer: async (answer) => answered(await terminal.answer(answer)),
		...(storeFile === null ? {} : { attach: conversationAttach(intl, agent, storeFile) }),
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
		commandTime: (command) => commandTime(feed.current().conversation.source, command),
		dismiss: async (requestId) => answered(await terminal.dismiss(requestId)),
		// The Agent's earlier conversations are picked from the view's own list of them, never its own.
		...(earlier === null
			? {}
			: {
					earlierConversations: earlier,
					resumeConversation: async (conversationId) =>
						acted(await terminal.resume(conversationId)),
				}),
		editQueued: async (messageId) => acted(await terminal.editQueued(messageId)),
		newConversation: async () => acted(await terminal.newConversation()),
		openControl: async (controlId) => acted(await terminal.openControl(controlId)),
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
			const { cause, reason: said } = refused(reason);
			return { cause, reason: said, text, unsure: false };
		},
		removeQueued: async (messageId) => acted(await terminal.removeQueued(messageId)),
		send: async (message) => {
			// The input box puts a message that is not sent back into the draft.
			draft.write({ over: null, text: '' });
			const result = await terminal.send(message);
			switch (result.kind) {
				case 'done':
					return DONE;
				case 'queued':
					return { kind: 'queued', reason: result.reason === null ? null : refusal(result.reason) };
				case 'refused':
					return sendRefused(result.reason);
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
		showBackground: async (taskId) => acted(await terminal.showBackground(taskId)),
		stop: async () => acted(await terminal.stop()),
		stopBackground: async (taskId) => acted(await terminal.stopBackground(taskId)),
		...(suggest === undefined ? {} : { suggest }),
		takeHandedBack: (id) => terminal.takeHandedBack(id),
		...(cancelSideQuestion === null
			? {}
			: { cancelSideQuestion: async (questionId) => acted(await cancelSideQuestion(questionId)) }),
		writeDraft: (unsent) => {
			draft.write(unsent);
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
	keep,
	ports,
	previous,
	storeFile,
	subagents,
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
							storeFile,
						}),
						current: feed.current,
						now: feed.now,
						subscribe: feed.subscribe,
					},
		[commands, draft, earlier, feed, findFiles, intl, previous, storeFile, terminal],
	);
	if (opened !== null) {
		return (
			<SubagentConversation
				key={opened.link.id}
				ancestors={ancestors}
				focusRequest={focusRequest}
				hoverless={hoverless}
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
			keep={keep}
			ports={viewPorts}
			revealRequest={returned}
			showInternalSteps={false}
			trail={null}
		/>
	);
}
