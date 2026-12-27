import { agentConversationRequestsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { Button, ProductIcon } from '@orchbee/ui/components';
import { useMemo, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';

import type {
	AgentConversationSource,
	ApprovalOption,
	PendingPlanReview,
} from '../../../../../../../../../agent-conversation-model';
import { landingOption } from '../../../../../../../../../agent-conversation-policy';
import { planOptionWording } from '../../../../../../utils/option-wording';
import { useArmed } from '../../../../hooks/useArmed';
import { useSeenToEnd } from '../../hooks/useSeenToEnd';
import type { RequestAnswering, RequestDraft } from '../../types/request-draft';
import { agentName } from '../../utils/agentName';
import { decisionOf } from '../../utils/decisionOf';
import { focusDigitOption, leavesCard } from '../../../../utils/card-keys';
import { planTitle } from '../../utils/request-title';
import { requestContentKey } from '../../utils/requestContentKey';
import { DecisionButtons } from '../decision-buttons/DecisionButtons';
import { FeedbackInput } from '../feedback-input/FeedbackInput';
import { OptionList } from '../option-list/OptionList';
import { RequestCard } from '../request-card/RequestCard';

interface PlanReviewCardProps {
	readonly request: PendingPlanReview;
	readonly draft: RequestDraft;
	readonly source: AgentConversationSource;
	readonly pager: ReactNode;
	readonly answering: RequestAnswering;
	readonly revealItem: (itemId: string) => void;
	/** Hands focus back to the input box. */
	readonly onLeave: () => void;
}

/**
 * A plan the Agent waits for the person to review: the plan stays in the conversation, which a button
 * brings into sight, and the card holds the answers the Agent takes. An answer to keep planning takes
 * a word on what to change, which may stay empty.
 */
export function PlanReviewCard({
	answering,
	draft,
	onLeave,
	pager,
	request,
	revealItem,
	source,
}: PlanReviewCardProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { review } = request;
	const content = useMemo(() => requestContentKey(request), [request]);
	const seen = useSeenToEnd(content);
	const armed = useArmed(`${content}:${String(seen.jumps)}`);
	const busy = request.state === 'submitting' || draft.sent !== null;
	const ready = (answer: HTMLElement | null): boolean => armed() && !busy && seen.shown(answer);
	const choose = useMemoizedFn((option: ApprovalOption, answer: HTMLElement | null) => {
		if (!ready(answer)) return;
		if (option.kind === 'reject-with-feedback') {
			answering.change(request.id, (current) => ({ ...current, feedbackOption: option.id }));
			return;
		}
		answering.answer({
			answers: [],
			command: null,
			note: null,
			optionId: option.id,
			requestId: request.id,
		});
	});
	const submit = useMemoizedFn((event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (draft.feedbackOption === null || !ready(null)) return;
		const note = draft.feedback.trim();
		answering.answer({
			answers: [],
			command: null,
			note: note === '' ? null : note,
			optionId: draft.feedbackOption,
			requestId: request.id,
		});
	});
	/** Leaves off saying what to change, with every answer to choose from again. */
	const takeBack = useMemoizedFn(() => {
		answering.change(request.id, (current) => ({ ...current, feedbackOption: null }));
	});
	const keyDown = useMemoizedFn((event: KeyboardEvent<HTMLFormElement>) => {
		if (leavesCard(event.nativeEvent)) {
			event.preventDefault();
			if (draft.feedbackOption === null) onLeave();
			else takeBack();
			return;
		}
		if (focusDigitOption(event.nativeEvent, event.currentTarget)) event.preventDefault();
	});
	const wording = useMemoizedFn((option: ApprovalOption) => planOptionWording(option, source));
	const agent = intl.formatMessage(agentName(source));
	const { name, planItemId } = review;
	const title = planTitle(intl, name, agent);
	const decision = useMemo(() => decisionOf(review.options), [review.options]);
	const landing = landingOption(request);
	const chosen = draft.sent?.optionId ?? null;
	let actions: ReactNode = null;
	let lead: ReactNode = null;
	if (draft.feedbackOption !== null) {
		lead = (
			<FeedbackInput
				autoFocus
				disabled={busy}
				placeholder={intl.formatMessage(agentConversationRequestsMessages.planFeedbackPlaceholder)}
				value={draft.feedback}
				onChange={(feedback) =>
					answering.change(request.id, (current) => ({ ...current, feedback }))
				}
			/>
		);
		actions = (
			<>
				<Button disabled={busy} size='sm' type='button' variant='ghost' onClick={takeBack}>
					{intl.formatMessage(agentConversationRequestsMessages.feedbackCancel)}
				</Button>
				<Button disabled={busy} size='sm' type='submit'>
					{intl.formatMessage(
						source === 'antigravity'
							? agentConversationRequestsMessages.planChangeSend
							: agentConversationRequestsMessages.planFeedbackSend,
					)}
				</Button>
			</>
		);
	} else {
		if (planItemId !== null) {
			lead = (
				<Button size='sm' type='button' variant='ghost' onClick={() => revealItem(planItemId)}>
					<ProductIcon name='eye' />
					{intl.formatMessage(
						name === null
							? agentConversationRequestsMessages.viewPlan
							: agentConversationRequestsMessages.viewPlanNamed,
					)}
				</Button>
			);
		}
		if (decision !== null) {
			actions = (
				<DecisionButtons
					agent={agent}
					busy={busy}
					chosen={chosen}
					decision={decision}
					landing={landing}
					wording={wording}
					onChoose={(option) => choose(option, null)}
				/>
			);
		}
	}
	return (
		<RequestCard
			actions={actions}
			busy={busy}
			failure={draft.failure}
			label={title}
			lead={lead}
			note={null}
			origin={request.origin}
			pager={pager}
			revealItem={revealItem}
			seen={seen}
			title={title}
			top={null}
			onKeyDown={keyDown}
			onSubmit={submit}
		>
			{decision === null ? (
				<OptionList
					agent={agent}
					busy={busy}
					chosen={chosen ?? draft.feedbackOption}
					landing={landing}
					options={review.options}
					wording={wording}
					onChoose={choose}
				/>
			) : null}
		</RequestCard>
	);
}
