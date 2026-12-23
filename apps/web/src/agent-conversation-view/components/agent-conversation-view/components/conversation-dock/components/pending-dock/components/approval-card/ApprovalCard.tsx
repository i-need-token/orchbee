import { agentConversationRequestsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { Button } from '@orchbee/ui/components';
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
import { focusDigitOption, leavesCard } from '../../../../utils/card-keys';
import { requestContentKey } from '../../utils/requestContentKey';
import { approvalTitle } from '../../utils/request-title';
import { ApprovalDetails } from '../approval-details/ApprovalDetails';
import { FeedbackInput } from '../feedback-input/FeedbackInput';
import { OptionList } from '../option-list/OptionList';
import { RequestCard } from '../request-card/RequestCard';
import styles from './ApprovalCard.module.css';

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
 * options its terminal offers, which answer at once. An option that asks what to do instead opens a
 * box for it first, and a command the person may change opens in a box of its own.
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
	/** Whether the card takes an answer now; one too early or before its end was seen is lost. */
	const ready = (): boolean => {
		if (!armed() || busy) return false;
		if (seen.seen) return true;
		seen.scrollToEnd();
		return false;
	};
	const choose = useMemoizedFn((option: ApprovalOption) => {
		if (!ready()) return;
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
		if (!ready()) return;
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
	const keyDown = useMemoizedFn((event: KeyboardEvent<HTMLFormElement>) => {
		if (leavesCard(event.nativeEvent)) {
			event.preventDefault();
			onLeave();
			return;
		}
		if (focusDigitOption(event.nativeEvent, event.currentTarget)) event.preventDefault();
	});
	const editing = draft.command;
	const edit = useMemoizedFn((command: string) => change((current) => ({ ...current, command })));
	const { subject } = approval;
	const editable =
		approval.editable && subject.kind === 'command' && allow !== null && editing === null;
	let actions: ReactNode = null;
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
		actions = (
			<Button disabled={busy} size='sm' type='submit' variant='destructive'>
				{intl.formatMessage(agentConversationRequestsMessages.feedbackSend)}
			</Button>
		);
	}
	const title = approvalTitle(intl, subject);
	return (
		<RequestCard
			actions={actions}
			busy={busy}
			label={firstLine(title)}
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
			{editable ? (
				<button
					className={styles['edit']}
					type='button'
					onClick={() => {
						if (subject.kind === 'command') edit(subject.command);
					}}
				>
					{intl.formatMessage(agentConversationRequestsMessages.editCommand)}
				</button>
			) : null}
			{editing === null ? (
				<OptionList
					agent={intl.formatMessage(agentName(source))}
					busy={busy}
					chosen={draft.sent?.optionId ?? draft.feedbackOption}
					landing={landingOption(request)}
					options={approval.options}
					wording={approvalOptionWording}
					onChoose={choose}
				/>
			) : null}
			{draft.feedbackOption === null || editing !== null ? null : (
				<FeedbackInput
					placeholder={intl.formatMessage(agentConversationRequestsMessages.feedbackPlaceholder)}
					value={draft.feedback}
					onChange={(feedback) => change((current) => ({ ...current, feedback }))}
				/>
			)}
		</RequestCard>
	);
}
