import { agentConversationRequestsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	memo,
	useContext,
	useImperativeHandle,
	useMemo,
	useRef,
	useState,
	type ReactNode,
	type Ref,
} from 'react';

import type {
	AgentConversationSource,
	PendingRequest,
} from '../../../../../../../agent-conversation-model';
import type {
	ConversationActions,
	PendingAnswer,
} from '../../../../../../agent-conversation-view-ports';
import { ConversationViewContext } from '../../../../contexts/conversation-view-context';
import { useFocusKept } from '../../hooks/useFocusKept';
import type { ConversationDockLinks, DockRequestsHandle } from '../../types/dock-parts';
import { ApprovalCard } from './components/approval-card/ApprovalCard';
import { AskedLine } from './components/asked-line/AskedLine';
import { PlanReviewCard } from './components/plan-review-card/PlanReviewCard';
import { QuestionCard } from './components/question-card/QuestionCard';
import { RequestPager } from './components/request-pager/RequestPager';
import { useArrivalAnnouncement } from './hooks/useArrivalAnnouncement';
import { useRequestDrafts } from './hooks/useRequestDrafts';
import type { RequestAnswering, RequestFailure } from './types/request-draft';
import { agentName } from './utils/agentName';
import { draftOf, typedText } from './utils/request-drafts';
import styles from './PendingDock.module.css';

interface PendingDockProps {
	readonly ref?: Ref<DockRequestsHandle> | undefined;
	readonly pending: readonly PendingRequest[];
	/** The Agent, whose words for its options and settings the cards use. */
	readonly source: AgentConversationSource;
	readonly actions: Partial<ConversationActions>;
	/** Hands focus back to the input box, and what was typed into a request that went void to its draft. */
	readonly links: ConversationDockLinks;
	/** Brings an item of the conversation into sight, as the plan a review is about. */
	readonly revealItem: (itemId: string) => void;
	/** Stops the Agent's turn, which a question takes the button of; null where nothing here can. */
	readonly stop: (() => void) | null;
}

type Answer = ConversationActions['answer'];

const UNCONFIRMED: RequestFailure = { kind: 'unconfirmed' };

/** Moves focus into the dock: to the card that shows, where its first option lands, or its line. */
function focusIn(root: HTMLElement | null): boolean {
	if (root === null) return false;
	const target =
		root.querySelector<HTMLElement>('[data-card] [data-landing]:not(:disabled)') ??
		root.querySelector<HTMLElement>(
			'[data-card] :is(button, input, textarea):not(:disabled, [tabindex="-1"])',
		) ??
		root.querySelector<HTMLElement>('[data-asked-line]');
	if (target === null) return false;
	target.focus();
	return true;
}

/** The pager button that turned a card, which keeps the focus in the card that takes its place. */
interface PagerTurn {
	readonly of: 'asked' | 'waiting';
	readonly direction: 'next' | 'previous';
	/** The request it turned to, past which the turn no longer says where focus goes. */
	readonly to: string | null;
}

/** Moves focus to the button of a pager that turned, or the other one where it cannot turn on. */
function focusPager(root: HTMLElement | null, turn: PagerTurn): boolean {
	if (root === null) return false;
	const pager = `[data-pager-of='${turn.of}']`;
	const target =
		root.querySelector<HTMLElement>(`${pager} [data-pager='${turn.direction}']:not(:disabled)`) ??
		root.querySelector<HTMLElement>(`${pager} [data-pager]:not(:disabled)`);
	if (target === null) return false;
	target.focus();
	return true;
}

/** The request that shows of several: the one picked, or the first where it left. */
function shownOf(
	requests: readonly PendingRequest[],
	picked: string | null,
): { readonly request: PendingRequest | null; readonly index: number } {
	const index = Math.max(
		0,
		requests.findIndex((request) => request.id === picked),
	);
	return { index, request: requests[index] ?? null };
}

/**
 * What the Agent asks of the person, in the dock's box: what it stopped for, one request at a time
 * with the way to the others, and the questions it asked without stopping, in a line that opens to
 * answer them. A screen reader hears each request as it arrives.
 */
export const PendingDock = memo(function PendingDock({
	actions,
	links,
	pending,
	ref,
	revealItem,
	source,
	stop,
}: PendingDockProps): ReactNode {
	const intl = useOrchbeeIntl();
	const capabilities = useContext(ConversationViewContext);
	const root = useRef<HTMLDivElement>(null);
	const { asked: isAsked, change, drafts } = useRequestDrafts(pending, links.appendToDraft);
	const announcement = useArrivalAnnouncement(pending, intl.formatMessage(agentName(source)));
	const waiting = useMemo(() => pending.filter((request) => request.blocking), [pending]);
	const questions = useMemo(() => pending.filter((request) => !request.blocking), [pending]);
	const [picked, setPicked] = useState<string | null>(null);
	const [pickedQuestion, setPickedQuestion] = useState<string | null>(null);
	const [open, setOpen] = useState(false);
	// The line of questions closes with its last question, so that the next one never opens it.
	if (open && questions.length === 0) setOpen(false);
	const shown = shownOf(waiting, picked);
	const shownQuestion = shownOf(questions, pickedQuestion);
	// An answer whose effect never showed may still have been taken, so what was typed for it stays
	// where it is rather than in the input box, from which it would go again.
	const settle = useMemoizedFn(
		(requestId: string, typed: string | null, result: Awaited<ReturnType<Answer>>) => {
			if (result.kind === 'done') return;
			if (isAsked(requestId)) {
				const failure: RequestFailure =
					result.kind === 'unconfirmed' ? UNCONFIRMED : { kind: 'failed', reason: result.reason };
				change(requestId, (current) => ({ ...current, failure, sent: null }));
			} else if (typed !== null && result.kind === 'failed') links.appendToDraft(typed);
		},
	);
	const answer = useMemoizedFn((value: PendingAnswer) => {
		const send = actions.answer;
		if (send === undefined || !isAsked(value.requestId)) return;
		const typed = typedText({ ...draftOf(drafts, value.requestId), sent: null });
		change(value.requestId, (current) => ({
			...current,
			failure: null,
			sent: { optionId: value.optionId },
		}));
		send(value).then(
			(result) => settle(value.requestId, typed, result),
			() => settle(value.requestId, typed, { kind: 'failed', reason: null }),
		);
	});
	const dismiss = useMemoizedFn((requestId: string) => {
		const send = actions.dismiss;
		if (send === undefined || !isAsked(requestId)) return;
		change(requestId, (current) => ({ ...current, failure: null, sent: { optionId: null } }));
		send(requestId).then(
			(result) => settle(requestId, null, result),
			() => settle(requestId, null, { kind: 'failed', reason: null }),
		);
	});
	const answering = useMemo(
		(): RequestAnswering => ({ answer, change, dismiss }),
		[answer, change, dismiss],
	);
	const focus = useMemoizedFn(() => focusIn(root.current));
	const rest = useMemoizedFn((): boolean => {
		const shownCard = root.current?.querySelector<HTMLElement>('[data-card]') ?? null;
		shownCard?.focus({ preventScroll: true });
		return shownCard !== null;
	});
	useImperativeHandle(ref, () => ({ focus, rest }), [focus, rest]);
	const turned = useRef<PagerTurn | null>(null);
	const focusKept = useMemoizedFn((): boolean => {
		const turn = turned.current;
		turned.current = null;
		const to = turn?.of === 'asked' ? shownQuestion.request : shown.request;
		if (turn !== null && turn.to === (to?.id ?? null) && focusPager(root.current, turn))
			return true;
		return focusIn(root.current);
	});
	useFocusKept(
		root,
		`${shown.request?.id ?? ''}\n${open ? (shownQuestion.request?.id ?? '') : ''}`,
		focusKept,
		links.focusComposer,
	);
	const card = (request: PendingRequest | null, pager: ReactNode): ReactNode => {
		if (request === null) return null;
		const draft = draftOf(drafts, request.id);
		if (request.kind === 'approval') {
			return (
				<ApprovalCard
					key={request.id}
					answering={answering}
					draft={draft}
					pager={pager}
					request={request}
					revealItem={revealItem}
					source={source}
					onLeave={links.focusComposer}
				/>
			);
		}
		if (request.kind === 'plan-review') {
			return (
				<PlanReviewCard
					key={request.id}
					answering={answering}
					draft={draft}
					pager={pager}
					request={request}
					revealItem={revealItem}
					source={source}
					onLeave={links.focusComposer}
				/>
			);
		}
		return (
			<QuestionCard
				key={request.id}
				answering={answering}
				draft={draft}
				pager={pager}
				request={request}
				revealItem={revealItem}
				source={source}
				stop={stop}
				onLeave={links.focusComposer}
			/>
		);
	};
	const shows = waiting.length > 0 || questions.length > 0;
	return (
		<div
			ref={root}
			aria-label={intl.formatMessage(agentConversationRequestsMessages.dockLabel)}
			className={styles['root']}
			role='region'
		>
			<div aria-live='polite' className={styles['announcer']}>
				{announcement}
			</div>
			{capabilities === null || !shows ? null : (
				<div className={styles['stack']}>
					{card(
						shown.request,
						waiting.length > 1 ? (
							<RequestPager
								count={waiting.length}
								index={shown.index}
								of='waiting'
								text={intl.formatMessage(agentConversationRequestsMessages.pager, {
									count: waiting.length,
									index: shown.index + 1,
								})}
								onPage={(index) => {
									const to = waiting[index]?.id ?? null;
									turned.current = {
										direction: index > shown.index ? 'next' : 'previous',
										of: 'waiting',
										to,
									};
									setPicked(to);
								}}
							/>
						) : null,
					)}
					{questions.length === 0 ? null : (
						<AskedLine count={questions.length} open={open} onToggle={() => setOpen(!open)} />
					)}
					{open
						? card(
								shownQuestion.request,
								questions.length > 1 ? (
									<RequestPager
										count={questions.length}
										index={shownQuestion.index}
										of='asked'
										text={intl.formatMessage(agentConversationRequestsMessages.questionPosition, {
											count: questions.length,
											index: shownQuestion.index + 1,
										})}
										onPage={(index) => {
											const to = questions[index]?.id ?? null;
											turned.current = {
												direction: index > shownQuestion.index ? 'next' : 'previous',
												of: 'asked',
												to,
											};
											setPickedQuestion(to);
										}}
									/>
								) : null,
							)
						: null}
				</div>
			)}
		</div>
	);
});
