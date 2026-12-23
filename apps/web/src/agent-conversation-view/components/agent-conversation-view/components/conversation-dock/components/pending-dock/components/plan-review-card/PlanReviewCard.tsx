import { agentConversationRequestsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { Button } from '@orchbee/ui/components';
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
import { focusDigitOption, leavesCard } from '../../../../utils/card-keys';
import { planTitle } from '../../utils/request-title';
import { requestContentKey } from '../../utils/requestContentKey';
import { FeedbackInput } from '../feedback-input/FeedbackInput';
import { OptionList } from '../option-list/OptionList';
import { RequestCard } from '../request-card/RequestCard';
import styles from './PlanReviewCard.module.css';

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
 * A plan the Agent waits for the person to review: the plan stays in the conversation, which a link
 * brings into sight, and the card holds the options the Agent offers. An option to keep planning
 * takes a word on what to change, which may stay empty.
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
	const ready = (): boolean => {
		if (!armed() || busy) return false;
		if (seen.seen) return true;
		seen.scrollToEnd();
		return false;
	};
	const choose = useMemoizedFn((option: ApprovalOption) => {
		if (!ready()) return;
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
		if (draft.feedbackOption === null || !ready()) return;
		const note = draft.feedback.trim();
		answering.answer({
			answers: [],
			command: null,
			note: note === '' ? null : note,
			optionId: draft.feedbackOption,
			requestId: request.id,
		});
	});
	const keyDown = useMemoizedFn((event: KeyboardEvent<HTMLFormElement>) => {
		if (leavesCard(event.nativeEvent)) {
			event.preventDefault();
			onLeave();
			return;
		}
		if (focusDigitOption(event.nativeEvent, event.currentTarget)) event.preventDefault();
	});
	const wording = useMemoizedFn((option: ApprovalOption) => planOptionWording(option, source));
	const agent = intl.formatMessage(agentName(source));
	const { name, planItemId } = review;
	const title = planTitle(intl, name, agent);
	return (
		<RequestCard
			actions={
				draft.feedbackOption === null ? null : (
					<Button disabled={busy} size='sm' type='submit'>
						{intl.formatMessage(
							source === 'antigravity'
								? agentConversationRequestsMessages.planChangeSend
								: agentConversationRequestsMessages.planFeedbackSend,
						)}
					</Button>
				)
			}
			busy={busy}
			label={title}
			origin={request.origin}
			pager={pager}
			revealItem={revealItem}
			seen={seen}
			failure={draft.failure}
			note={null}
			title={title}
			top={
				planItemId === null ? null : (
					<button className={styles['view']} type='button' onClick={() => revealItem(planItemId)}>
						{intl.formatMessage(
							name === null
								? agentConversationRequestsMessages.viewPlan
								: agentConversationRequestsMessages.viewPlanNamed,
						)}
					</button>
				)
			}
			onKeyDown={keyDown}
			onSubmit={submit}
		>
			<OptionList
				agent={agent}
				busy={busy}
				chosen={draft.sent?.optionId ?? draft.feedbackOption}
				landing={landingOption(request)}
				options={review.options}
				wording={wording}
				onChoose={choose}
			/>
			{draft.feedbackOption === null ? null : (
				<FeedbackInput
					placeholder={intl.formatMessage(
						agentConversationRequestsMessages.planFeedbackPlaceholder,
					)}
					value={draft.feedback}
					onChange={(feedback) =>
						answering.change(request.id, (current) => ({ ...current, feedback }))
					}
				/>
			)}
		</RequestCard>
	);
}
