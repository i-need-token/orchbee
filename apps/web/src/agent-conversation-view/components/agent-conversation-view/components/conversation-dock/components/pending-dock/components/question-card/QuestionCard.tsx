import {
	agentConversationComposerMessages,
	agentConversationRequestsMessages,
	useOrchbeeIntl,
} from '@orchbee/i18n';
import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	Button,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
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
import { BusyIcon } from '../../../../../busy-icon/BusyIcon';
import { useArmed } from '../../../../hooks/useArmed';
import { useSeenToEnd } from '../../hooks/useSeenToEnd';
import type { QuestionDraft, RequestAnswering, RequestDraft } from '../../types/request-draft';
import { focusDigitOption, leavesCard, submitsChoice } from '../../../../utils/card-keys';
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
import { FeedbackInput } from '../feedback-input/FeedbackInput';
import { QuestionChoices } from '../question-choices/QuestionChoices';
import { QuestionPlace } from '../question-place/QuestionPlace';
import { QuestionTabs } from '../question-tabs/QuestionTabs';
import { RequestCard } from '../request-card/RequestCard';
import { RequestTitle } from '../request-title/RequestTitle';
import styles from './QuestionCard.module.css';

interface QuestionCardProps {
	readonly request: PendingQuestions;
	readonly draft: RequestDraft;
	readonly source: AgentConversationSource;
	readonly pager: ReactNode;
	readonly answering: RequestAnswering;
	readonly revealItem: (itemId: string) => void;
	/** Stops the Agent's turn; null where nothing here can. */
	readonly stop: (() => void) | null;
	/** Hands focus back to the input box. */
	readonly onLeave: () => void;
}

/**
 * Questions the Agent asks. One that takes one answer is answered by the press on it, or in the
 * person's own words at the card's foot, where the input box's text is otherwise. Where several
 * answers go, or several questions go at once with a tab for each, choosing only chooses: "Submit"
 * sends them all, after the way through the rest. Questions left unanswered keep the answer back, or
 * ask once more where the Agent takes it that way. Where the Agent asks several one at a time, the
 * card says which of them this one is, and its answer or the way out brings the next. The way out the
 * Agent offers, and its countdown, show where it has them; a question it asked without stopping can
 * always go unanswered. The button that stops the Agent stays where the input box has it.
 */
export function QuestionCard({
	answering,
	draft,
	onLeave,
	pager,
	request,
	revealItem,
	source,
	stop,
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
		form.current?.querySelector<HTMLElement>('[data-landing], [data-option], input')?.focus();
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
	const choose = useMemoizedFn((id: string, pressed: HTMLElement) => {
		if (question === undefined || busy || !armed() || !seen.shown(pressed)) return;
		const chosen: QuestionDraft = {
			...questionDraftOf(draft, question),
			chosen: [id],
			otherChosen: false,
		};
		answer(() => chosen);
		// With a note to go with it, choosing only chooses.
		if (chosen.note !== null) return;
		if (count > 1) {
			if (ahead !== undefined) turnTo(ahead);
			return;
		}
		answering.answer({
			answers: answersOf(set, { ...draft, answers: { ...draft.answers, [question.id]: chosen } }),
			command: null,
			note: null,
			optionId: null,
			requestId: request.id,
		});
	});
	const check = useMemoizedFn((id: string, checked: boolean) => {
		answer((current) => {
			const rest = current.chosen.filter((one) => one !== id);
			return { ...current, chosen: checked ? [...rest, id] : rest };
		});
	});
	const write = useMemoizedFn((other: string) => {
		answer((current) => {
			const typed = other.trim() !== '';
			const chosen = question?.multiple !== true && typed ? [] : current.chosen;
			return { ...current, chosen, other, otherChosen: typed };
		});
	});
	const send = useMemoizedFn(() => {
		if (!armed() || busy || !seen.shown(null)) return;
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
		if (!busy && focusDigitOption(native, event.currentTarget)) event.preventDefault();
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
	const words = question.allowsOther || question.options.length === 0;
	const written = words && own.other.trim() !== '';
	/** Whether the press on an option is the whole answer, which leaves nothing to submit but words. */
	const atOnce =
		count === 1 && !question.multiple && own.note === null && question.options.length > 0;
	const stopLabel = intl.formatMessage(agentConversationComposerMessages.stop);
	return (
		<RequestCard
			actions={
				<>
					{dismiss === null || (atOnce && written) ? null : (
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
					{atOnce && !written ? null : (
						<Button disabled={busy} size='sm' type='submit'>
							{busy ? <BusyIcon /> : null}
							{label}
						</Button>
					)}
					{stop === null || !request.blocking ? null : (
						<Tooltip>
							<TooltipTrigger
								render={
									<Button
										aria-label={stopLabel}
										size='icon-sm'
										type='button'
										variant='secondary'
										onClick={stop}
									/>
								}
							>
								<ProductIcon name='stop' />
							</TooltipTrigger>
							<TooltipContent>{stopLabel}</TooltipContent>
						</Tooltip>
					)}
				</>
			}
			busy={busy}
			cardRef={form}
			failure={draft.failure}
			label={firstMarkdownLine(question.title)}
			lead={
				words ? (
					<FeedbackInput
						key={question.id}
						disabled={busy}
						labelledBy={question.options.length === 0 ? titleId : undefined}
						landing={question.options.length === 0}
						placeholder={intl.formatMessage(
							question.options.length === 0
								? messages.answerPlaceholder
								: messages.otherPlaceholder,
						)}
						value={own.other}
						onChange={write}
					/>
				) : null
			}
			note={note}
			origin={request.origin}
			pager={null}
			revealItem={revealItem}
			seen={seen}
			title={null}
			top={
				count > 1 ? (
					<QuestionTabs
						answered={(index) => {
							const at = set.questions[index];
							return at !== undefined && answered(at, questionDraftOf(draft, at));
						}}
						current={page}
						questions={set.questions}
						onSelect={show}
					/>
				) : null
			}
			onKeyDown={keyDown}
			onSubmit={submit}
		>
			<RequestTitle
				end={pager ?? (position === null ? null : <QuestionPlace position={position} />)}
			>
				<div id={titleId}>
					<CardMarkdown text={question.title} />
				</div>
				{request.expiresAt === null ? null : (
					<Countdown agent={agent} expiresAt={request.expiresAt} />
				)}
			</RequestTitle>
			{question.options.length === 0 ? null : (
				<QuestionChoices
					key={question.id}
					answer={own}
					disabled={busy}
					labelledBy={titleId}
					landing={landingOption(request, page)}
					name={`${request.id}:${question.id}`}
					question={question}
					onCheck={check}
					onChoose={choose}
				/>
			)}
			{question.allowsNote ? (
				<div className={styles['note']}>
					{own.note === null ? (
						<Button
							disabled={busy}
							size='sm'
							type='button'
							variant='ghost'
							onClick={() => answer((current) => ({ ...current, note: '' }))}
						>
							<ProductIcon name='edit' />
							{intl.formatMessage(messages.addNote)}
						</Button>
					) : (
						<FeedbackInput
							autoFocus
							disabled={busy}
							placeholder={intl.formatMessage(messages.notePlaceholder, { agent })}
							value={own.note}
							onChange={(text) => answer((current) => ({ ...current, note: text }))}
						/>
					)}
				</div>
			) : null}
		</RequestCard>
	);
}
