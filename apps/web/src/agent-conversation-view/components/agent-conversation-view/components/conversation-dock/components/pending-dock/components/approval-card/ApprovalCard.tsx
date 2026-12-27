import { agentConversationRequestsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { Button, ProductIcon } from '@orchbee/ui/components';
import { useMemo, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';

import type {
	AgentConversationSource,
	ApprovalOption,
	PendingApproval,
} from '../../../../../../../../../agent-conversation-model';
import { landingOption } from '../../../../../../../../../agent-conversation-policy';
import { firstLine } from '../../../../../../utils/conversation-format';
import { approvalOptionWording } from '../../../../../../utils/option-wording';
import { useArmed } from '../../../../hooks/useArmed';
import { useSeenToEnd } from '../../hooks/useSeenToEnd';
import { useTextsToRead } from '../../hooks/useTextsToRead';
import type { RequestAnswering, RequestDraft } from '../../types/request-draft';
import { agentName } from '../../utils/agentName';
import { decisionOf } from '../../utils/decisionOf';
import { focusDigitOption, leavesCard } from '../../../../utils/card-keys';
import { requestContentKey } from '../../utils/requestContentKey';
import { approvalTitle } from '../../utils/request-title';
import { ApprovalDetails } from '../approval-details/ApprovalDetails';
import { DecisionButtons } from '../decision-buttons/DecisionButtons';
import { FeedbackInput } from '../feedback-input/FeedbackInput';
import { OptionList } from '../option-list/OptionList';
import { RequestCard } from '../request-card/RequestCard';

interface ApprovalCardProps {
	readonly request: PendingApproval;
	readonly draft: RequestDraft;
	readonly source: AgentConversationSource;
	readonly pager: ReactNode;
	readonly answering: RequestAnswering;
	readonly revealItem: (itemId: string) => void;
	/** Hands focus back to the input box. */
	readonly onLeave: () => void;
}

/**
 * An approval the Agent waits for: what it asks in a question, what there is to decide on, and the
 * answers its terminal offers, which answer at once: a yes and a no at the card's foot, or the options
 * in rows where they are more than that. An answer that says what to do instead opens a line for it
 * first, and a command the person may change opens in a box of its own.
 */
export function ApprovalCard({
	answering,
	draft,
	onLeave,
	pager,
	request,
	revealItem,
	source,
}: ApprovalCardProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { approval } = request;
	const texts = useMemo(
		() => [approval.input, ...approval.changes.map(({ diff }) => diff)],
		[approval],
	);
	const toRead = useTextsToRead(texts);
	const content = useMemo(
		() => `${requestContentKey(request)}:${String(toRead)}`,
		[request, toRead],
	);
	const seen = useSeenToEnd(content);
	const armed = useArmed(`${content}:${String(seen.jumps)}`);
	const busy = request.state === 'submitting' || draft.sent !== null;
	const allow = approval.options.find((option) => option.kind === 'allow-once') ?? null;
	const change = useMemoizedFn((update: (current: RequestDraft) => RequestDraft) =>
		answering.change(request.id, update),
	);
	/** Whether the card takes an answer now; one too early or not in sight yet is lost. */
	const ready = (answer: HTMLElement | null): boolean => armed() && !busy && seen.shown(answer);
	const choose = useMemoizedFn((option: ApprovalOption, answer: HTMLElement | null) => {
		if (!ready(answer)) return;
		if (option.kind === 'reject-with-feedback') {
			change((current) => ({ ...current, command: null, feedbackOption: option.id }));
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
		if (!ready(null)) return;
		if (draft.feedbackOption !== null) {
			const note = draft.feedback.trim();
			answering.answer({
				answers: [],
				command: null,
				note: note === '' ? null : note,
				optionId: draft.feedbackOption,
				requestId: request.id,
			});
			return;
		}
		if (draft.command !== null && allow !== null && draft.command.trim() !== '') {
			answering.answer({
				answers: [],
				command: draft.command,
				note: null,
				optionId: allow.id,
				requestId: request.id,
			});
		}
	});
	/** Leaves off telling the Agent what to do instead, with every answer to choose from again. */
	const takeBack = useMemoizedFn(() => {
		change((current) => ({ ...current, feedbackOption: null }));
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
	const editing = draft.command;
	const edit = useMemoizedFn((command: string) => change((current) => ({ ...current, command })));
	const { subject } = approval;
	const editable =
		approval.editable && subject.kind === 'command' && allow !== null && editing === null;
	const agent = intl.formatMessage(agentName(source));
	const decision = useMemo(() => decisionOf(approval.options), [approval.options]);
	const landing = landingOption(request);
	let actions: ReactNode = null;
	let lead: ReactNode = null;
	if (editing !== null) {
		actions = (
			<>
				<Button
					size='sm'
					type='button'
					variant='ghost'
					onClick={() => change((current) => ({ ...current, command: null }))}
				>
					{intl.formatMessage(agentConversationRequestsMessages.cancelEdit)}
				</Button>
				<Button disabled={busy || editing.trim() === ''} size='sm' type='submit'>
					{intl.formatMessage(agentConversationRequestsMessages.runEdited)}
				</Button>
			</>
		);
	} else if (draft.feedbackOption !== null) {
		lead = (
			<FeedbackInput
				autoFocus
				disabled={busy}
				placeholder={intl.formatMessage(agentConversationRequestsMessages.feedbackPlaceholder)}
				value={draft.feedback}
				onChange={(feedback) => change((current) => ({ ...current, feedback }))}
			/>
		);
		actions = (
			<>
				<Button disabled={busy} size='sm' type='button' variant='ghost' onClick={takeBack}>
					{intl.formatMessage(agentConversationRequestsMessages.feedbackCancel)}
				</Button>
				<Button disabled={busy} size='sm' type='submit'>
					{intl.formatMessage(agentConversationRequestsMessages.feedbackSend)}
				</Button>
			</>
		);
	} else {
		if (editable) {
			lead = (
				<Button
					disabled={busy}
					size='sm'
					type='button'
					variant='ghost'
					onClick={() => {
						if (subject.kind === 'command') edit(subject.command);
					}}
				>
					<ProductIcon name='edit' />
					{intl.formatMessage(agentConversationRequestsMessages.editCommand)}
				</Button>
			);
		}
		if (decision !== null) {
			actions = (
				<DecisionButtons
					agent={agent}
					busy={busy}
					chosen={draft.sent?.optionId ?? null}
					decision={decision}
					landing={landing}
					wording={approvalOptionWording}
					onChoose={(option) => choose(option, null)}
				/>
			);
		}
	}
	const title = approvalTitle(intl, subject);
	return (
		<RequestCard
			actions={actions}
			busy={busy}
			label={firstLine(title)}
			lead={lead}
			origin={request.origin}
			pager={pager}
			revealItem={revealItem}
			seen={seen}
			failure={draft.failure}
			note={null}
			title={firstLine(title)}
			top={null}
			onKeyDown={keyDown}
			onSubmit={submit}
		>
			<ApprovalDetails approval={approval} editing={editing} onEdit={edit} />
			{editing === null && decision === null ? (
				<OptionList
					agent={agent}
					busy={busy}
					chosen={draft.sent?.optionId ?? draft.feedbackOption}
					landing={landing}
					options={approval.options}
					wording={approvalOptionWording}
					onChoose={choose}
				/>
			) : null}
		</RequestCard>
	);
}
