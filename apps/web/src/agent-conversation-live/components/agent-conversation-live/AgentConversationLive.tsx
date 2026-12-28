import {
	agentConversationComposerMessages,
	agentConversationNavigationMessages,
	useOrchbeeIntl,
	type IntlShape,
} from '@orchbee/i18n';
import { useMemo, type ReactNode } from 'react';

import { agentAway } from '../../../agent-conversation-policy';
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
	LiveConversationDraft,
	LiveConversationFeed,
	LiveEarlierConversations,
	LiveInputSources,
	LiveReopening,
	LiveTerminalActions,
} from '../../agent-conversation-live-contract';
import type { LiveInterfaceRefusal } from '../../live-interface-contract';
import { inputActions } from '../../inputActions';
import { refusalText, reopenRefusalText } from '../../refusal-text';
import { SubagentConversation } from './components/subagent-conversation/SubagentConversation';
import { useConversationPorts } from './hooks/useConversationPorts';
import { useOpenedSubagent } from './hooks/useOpenedSubagent';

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
 * What the input box takes from where the Agent runs, the Agent's earlier conversations there, with
 * the way to one in a new Tab, and the way to open the Agent again once it exited.
 */
interface Sources extends LiveInputSources {
	readonly earlier: LiveEarlierConversations | null;
	readonly openInTab: AgentConversationLiveProps['openInTab'];
	readonly reopening: LiveReopening | null;
}

/**
 * The view's actions for a conversation whose Agent takes them through its terminal, each refusal in
 * plain words. An answer whose effect never showed stays unconfirmed, never tried again. The input
 * box's draft stays with the conversation while it does not show, until it is sent. An Agent that
 * exited goes to another conversation by opening again in it.
 */
function terminalActions(
	intl: IntlShape,
	feed: LiveConversationFeed,
	terminal: LiveTerminalActions,
	draft: LiveConversationDraft,
	previous: string | null,
	{ earlier, openInTab, reopening, ...sources }: Sources,
): Partial<ConversationActions> {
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
	/** Where the Agent stayed though asked to go to an earlier conversation, it has none such. */
	const resumed = (result: LiveActResult): ConversationActionResult => {
		if (result.kind === 'done' || result.reason !== 'no-effect') return acted(result);
		const { conversationGone } = agentConversationNavigationMessages;
		return { kind: 'failed', reason: intl.formatMessage(conversationGone) };
	};
	const reopened = (result: LiveActResult): ConversationActionResult => {
		if (result.kind === 'done') return DONE;
		const reason = reopenRefusalText(intl, result.reason, agent());
		return { cause: LASTING.get(result.reason), kind: 'failed', reason };
	};
	/** Goes to the conversation with this ID, or to a new one for null, as `go` does while the Agent runs. */
	const goTo = async (
		conversationId: string | null,
		go: () => Promise<LiveActResult>,
	): Promise<ConversationActionResult> =>
		reopening !== null && agentAway(feed.current().activity?.state ?? null)
			? reopened(await reopening.elsewhere(conversationId))
			: (conversationId === null ? acted : resumed)(await go());
	const showConversation = async (conversationId: string): Promise<boolean> => {
		const listed = earlier === null ? null : await earlier().catch(() => null);
		const open = listed?.conversations.find(({ id }) => id === conversationId)?.open;
		return open?.show?.() === true;
	};
	const resume = (conversationId: string): Promise<ConversationActionResult> =>
		goTo(conversationId, () => terminal.resume(conversationId));
	const { cancelSideQuestion, copyConversation, goBackTo } = terminal;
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
		...inputActions(intl, () => feed.current().conversation, sources),
		actOnPage: async (step) => answered(await terminal.actOnPage(step)),
		answer: async (answer) => answered(await terminal.answer(answer)),
		closeControl: async (controlId) => acted(await terminal.closeControl(controlId)),
		compact: async () => {
			const result = await terminal.compact();
			if (result.kind === 'done') return DONE;
			// The Agent does nothing at all where there is nothing to compact yet.
			return result.kind === 'not-started' || result.reason === 'no-effect'
				? { kind: 'failed', reason: intl.formatMessage(messages.compactNothing) }
				: refused(result.reason);
		},
		...(copyConversation === null
			? {}
			: { copyConversation: async () => acted(await copyConversation()) }),
		dismiss: async (requestId) => answered(await terminal.dismiss(requestId)),
		// The Agent's earlier conversations are picked from the view's own list of them, not from its own.
		...(earlier === null
			? {}
			: {
					earlierConversations: earlier,
					...(openInTab === null ? {} : { openConversationInTab: openInTab }),
					resumeConversation: resume,
					showConversation,
				}),
		editQueued: async (messageId) => acted(await terminal.editQueued(messageId)),
		...(goBackTo === null
			? {}
			: {
					goBackTo: async (messageId, files) => {
						const result = await goBackTo(messageId, files);
						// The Agent said no, for a reason of its own.
						return result.kind === 'refused' && result.reason === 'no-effect'
							? { kind: 'failed', reason: null }
							: acted(result);
					},
				}),
		manageConversations: async () => acted(await terminal.manageConversations()),
		newConversation: () => goTo(null, () => terminal.newConversation()),
		openControl: async (controlId) => acted(await terminal.openControl(controlId)),
		...(previous === null
			? {}
			: {
					previousConversation: async () =>
						(await showConversation(previous)) ? DONE : resume(previous),
				}),
		readDraft: () => draft.read(),
		takeReturned: () => {
			const back = draft.takeReturned();
			if (back === null) return null;
			const { refusal: reason, text } = back;
			if (reason === null) return { reason: null, text, unsure: true };
			const { cause, reason: said } = refused(reason);
			return { cause, reason: said, text, unsure: false };
		},
		removeQueued: async (messageId) => acted(await terminal.removeQueued(messageId)),
		...(reopening === null ? {} : { reopen: async () => reopened(await reopening.here()) }),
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
	elsewhere,
	feed,
	findFiles,
	focusRequest,
	hoverless,
	input,
	keep,
	openInTab,
	ports,
	previous,
	reopening,
	storeFile,
	subagents,
}: AgentConversationLiveProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { arriving, close, open, opened, returned, reveal } = useOpenedSubagent(
		conversation,
		feed,
		subagents,
	);
	const viewPorts = useConversationPorts({ conversation, feed, open, ports, subagents });
	const ancestors = useMemo(() => [{ back: close, name: null }], [close]);
	const { terminal } = feed;
	const viewFeed = useMemo<ConversationFeed>(
		() =>
			terminal === null
				? feed
				: {
						actions: {
							...feed.actions,
							...terminalActions(intl, feed, terminal, draft, previous, {
								commands,
								earlier,
								findFiles,
								openInTab,
								reopening,
								storeFile,
							}),
						},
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
			openInTab,
			previous,
			reopening,
			storeFile,
			terminal,
		],
	);
	if (arriving) return null;
	if (opened !== null) {
		return (
			<SubagentConversation
				key={opened.link.id}
				ancestors={ancestors}
				focusRequest={focusRequest}
				hoverless={hoverless}
				main={viewFeed}
				open={open}
				opened={opened}
				ports={ports}
				reveal={reveal}
				subagents={subagents}
			/>
		);
	}
	return (
		<AgentConversationView
			key='main'
			elsewhere={elsewhere}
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
