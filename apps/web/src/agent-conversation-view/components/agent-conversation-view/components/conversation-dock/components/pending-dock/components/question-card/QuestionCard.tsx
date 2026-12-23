import { agentConversationRequestsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { Button } from '@orchbee/ui/components';
import {
	useId,
	useMemo,
	useRef,
	useState,
	type FormEvent,
	type KeyboardEvent,
	type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';

import type {
	AgentConversationSource,
	PendingQuestions,
} from '../../../../../../../../../agent-conversation-model';
import { landingOption } from '../../../../../../../../../agent-conversation-policy';
import { firstMarkdownLine } from '../../../../../../utils/conversation-format';
import { useArmed } from '../../../../hooks/useArmed';
import { useSeenToEnd } from '../../hooks/useSeenToEnd';
import type { QuestionDraft, RequestAnswering, RequestDraft } from '../../types/request-draft';
import { digitOption, leavesCard, submitsChoice } from '../../../../utils/card-keys';
import {
	answered,
	answersOf,
	chosenCount,
	unansweredQuestions,
} from '../../utils/question-answers';
import { agentName } from '../../utils/agentName';
import { questionDraftOf } from '../../utils/request-drafts';
import { requestContentKey } from '../../utils/requestContentKey';
import { CardMarkdown } from '../card-markdown/CardMarkdown';
import { Countdown } from '../countdown/Countdown';
import { QuestionChoices } from '../question-choices/QuestionChoices';
import { QuestionPlace } from '../question-place/QuestionPlace';
import { QuestionTabs } from '../question-tabs/QuestionTabs';
import { RequestCard } from '../request-card/RequestCard';

interface QuestionCardProps {
	readonly request: PendingQuestions;
	readonly draft: RequestDraft;
	readonly source: AgentConversationSource;
	readonly pager: ReactNode;
	readonly answering: RequestAnswering;
	readonly revealItem: (itemId: string) => void;
	/** Hands focus back to the input box. */
	readonly onLeave: () => void;
}

/**
 * Questions the Agent asks, one at a time with a tab for each where there are several: choosing an
 * answer only chooses it, and "Submit" sends every answer at once, after "Next question" through the
 * rest. Questions left unanswered keep the answer back, or ask once more where the Agent takes it
 * that way. Where the Agent asks several one at a time, the card says which of them this one is, and
 * its answer or the way out brings the next. The way out the Agent offers, and its countdown, show
 * where it has them; a question it asked without stopping can always go unanswered.
 */
export function QuestionCard({
	answering,
	draft,
	onLeave,
	pager,
	request,
	revealItem,
	source,
}: QuestionCardProps): ReactNode {
	const intl = useOrchbeeIntl();
	const messages = agentConversationRequestsMessages;
	const agent = intl.formatMessage(agentName(source));
	const set = request.questions;
	const count = set.questions.length;
	const page = Math.min(draft.question, count - 1);
	const question = set.questions[page];
	const content = useMemo(() => requestContentKey(request), [request]);
	const seen = useSeenToEnd(`${content}:${String(page)}`);
	const armed = useArmed(`${content}:${String(seen.jumps)}`);
	const [confirming, setConfirming] = useState(false);
	/** Whether the person submitted before there was an answer. */
	const [early, setEarly] = useState(false);
	const form = useRef<HTMLFormElement>(null);
	const titleId = useId();
	const busy = request.state === 'submitting' || draft.sent !== null;
	const unanswered = unansweredQuestions(set, draft);
	// The next question goes to the one after this that waits for an answer; where every answer is
	// needed, it comes round to those left before this one, so that submitting ends the round.
	const ahead =
		unanswered.find((index) => index > page) ??
		(set.allowsPartial ? undefined : unanswered.find((index) => index < page));
	const last = ahead === undefined;
	const { position } = set;
	/** Whether the Agent asks another question once this one is answered or passed over. */
	const leadsOn = position !== null && position.index < position.count;
	const change = useMemoizedFn((update: (current: RequestDraft) => RequestDraft) =>
		answering.change(request.id, update),
	);
	const show = useMemoizedFn((next: number) => {
		setConfirming(false);
		setEarly(false);
		change((current) => ({ ...current, question: next }));
	});
	const turnTo = useMemoizedFn((next: number) => {
		flushSync(() => show(next));
		form.current?.querySelector<HTMLElement>('[data-landing], input')?.focus();
	});
	const answer = useMemoizedFn((update: (current: QuestionDraft) => QuestionDraft) => {
		if (question === undefined) return;
		setConfirming(false);
		setEarly(false);
		change((current) => ({
			...current,
			answers: { ...current.answers, [question.id]: update(questionDraftOf(current, question)) },
		}));
	});
	const send = useMemoizedFn(() => {
		if (!armed() || busy) return;
		if (!seen.seen) {
			seen.scrollToEnd();
			return;
		}
		if (ahead !== undefined) {
			turnTo(ahead);
			return;
		}
		const first = unanswered[0];
		if (first !== undefined && !set.allowsPartial) {
			// It takes the person to what is left to answer, which may be where they are.
			turnTo(first);
			setEarly(true);
			return;
		}
		if (first !== undefined && !confirming) {
			setConfirming(true);
			return;
		}
		answering.answer({
			answers: answersOf(set, draft),
			command: null,
			note: null,
			optionId: null,
			requestId: request.id,
		});
	});
	const submit = useMemoizedFn((event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		send();
	});
	const keyDown = useMemoizedFn((event: KeyboardEvent<HTMLFormElement>) => {
		const native = event.nativeEvent;
		if (leavesCard(native)) {
			event.preventDefault();
			onLeave();
			return;
		}
		if (submitsChoice(native)) {
			event.preventDefault();
			send();
			return;
		}
		const digit = digitOption(native);
		if (digit === null || busy) return;
		const input = event.currentTarget.querySelectorAll<HTMLInputElement>('[data-option]')[digit];
		if (input === undefined) return;
		event.preventDefault();
		if (input.type === 'checkbox' || !input.checked) input.click();
		const words = input.closest('[data-own]')?.querySelector<HTMLInputElement>('input[type=text]');
		(words ?? input).focus();
	});
	if (question === undefined) return null;
	const own = questionDraftOf(draft, question);
	let dismiss: string | null = null;
	if (!request.blocking) dismiss = intl.formatMessage(messages.dismissAsked);
	else if (set.dismiss !== null && source === 'claude-code') {
		dismiss = intl.formatMessage(messages.dismissReply);
	} else if (set.dismiss !== null && source === 'antigravity') {
		dismiss = intl.formatMessage(messages.dismissSkip);
	} else if (set.dismiss !== null) dismiss = set.dismiss;
	let label = intl.formatMessage(messages.submit);
	if (!last || leadsOn) label = intl.formatMessage(messages.nextQuestion);
	else if (confirming) label = intl.formatMessage(messages.submitAnyway);
	else if (question.multiple) {
		label = intl.formatMessage(messages.submitCount, { count: chosenCount(question, own) });
	}
	let note: string | null = null;
	// One question needs no count of those left unless it asks whether to go on without its answer.
	if (last && unanswered.length > 0 && (count > 1 || confirming)) {
		note = intl.formatMessage(confirming ? messages.unansweredConfirm : messages.unanswered, {
			count: unanswered.length,
		});
	} else if (early) note = intl.formatMessage(messages.answerFirst);
	return (
		<RequestCard
			actions={
				<>
					{dismiss === null ? null : (
						<Button
							disabled={busy}
							size='sm'
							type='button'
							variant='ghost'
							onClick={() => {
								if (!armed()) return;
								answering.dismiss(request.id);
								if (request.blocking && !leadsOn) onLeave();
							}}
						>
							{dismiss}
						</Button>
					)}
					<Button disabled={busy} size='sm' type='submit'>
						{label}
					</Button>
				</>
			}
			busy={busy}
			cardRef={form}
			label={firstMarkdownLine(question.title)}
			origin={request.origin}
			pager={pager}
			revealItem={revealItem}
			seen={seen}
			failure={draft.failure}
			note={note}
			title={null}
			top={
				count > 1 || position !== null || request.expiresAt !== null ? (
					<>
						{position === null ? null : <QuestionPlace position={position} />}
						{count > 1 ? (
							<QuestionTabs
								answered={(index) => {
									const at = set.questions[index];
									return at !== undefined && answered(at, questionDraftOf(draft, at));
								}}
								current={page}
								questions={set.questions}
								onSelect={show}
							/>
						) : null}
						{request.expiresAt === null ? null : (
							<Countdown agent={agent} expiresAt={request.expiresAt} />
						)}
					</>
				) : null
			}
			onKeyDown={keyDown}
			onSubmit={submit}
		>
			<div id={titleId}>
				<CardMarkdown text={question.title} />
			</div>
			<QuestionChoices
				key={question.id}
				agent={agent}
				answer={own}
				disabled={busy}
				labelledBy={titleId}
				landing={landingOption(request, page)}
				name={`${request.id}:${question.id}`}
				question={question}
				onAnswer={answer}
				onSubmit={send}
			/>
		</RequestCard>
	);
}
