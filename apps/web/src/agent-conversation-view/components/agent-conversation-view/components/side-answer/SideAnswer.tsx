import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	agentConversationComposerMessages,
	agentConversationMessages,
	useOrchbeeIntl,
} from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import { useMemo, useState, type ReactNode } from 'react';

import type {
	ConversationSideQuestion,
	ConversationText,
} from '../../../../../agent-conversation-model';
import { CONVERSATION_LIMITS, type SideAnswerRow } from '../../../../../agent-conversation-policy';
import { useConversationView } from '../../contexts/conversation-view-context';
import { agentName } from '../../utils/agentName';
import { BusyIcon } from '../busy-icon/BusyIcon';
import { CopyButton } from '../copy-button/CopyButton';
import { FoldedMarkdown } from '../folded-markdown/FoldedMarkdown';
import styles from './SideAnswer.module.css';

interface SideAnswerProps {
	readonly row: SideAnswerRow;
}

/** Why a cancel did not take, for the state the question was in when it was pressed. */
interface NotCancelled {
	readonly state: ConversationSideQuestion['state'];
	readonly text: string;
}

const messages = agentConversationMessages;

/**
 * What the Agent made of a question the person asked on the side, right under the question, a size
 * smaller than the conversation's answers and set apart from them: while it waits for the turn under
 * way to end, or the Agent answers it, a line that says so, with the way to cancel it while that
 * still can; then its answer in Markdown, folded when long, or where the Agent's screen alone shows
 * the answer, that this view cannot, with the way to see it there; or that it got no answer. Under
 * the newest alone, a quiet line says what is unusual of them all, once: that neither the
 * conversation nor the Agent keeps them. The way to copy an answer comes after it.
 */
export function SideAnswer({ row }: SideAnswerProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { actions, source } = useConversationView();
	const { question } = row;
	const agent = agentName(intl, source);
	const [cancelling, setCancelling] = useState(false);
	const [notCancelled, setNotCancelled] = useState<NotCancelled | null>(null);
	const { cancelSideQuestion, showScreen } = actions;
	const cancel = useMemoizedFn(() => {
		if (cancelSideQuestion === undefined) return;
		const { state } = question;
		setCancelling(true);
		setNotCancelled(null);
		const failed = (reason: string | null): void => {
			const text = intl.formatMessage(messages.sideCancelFailed);
			setNotCancelled({
				state,
				text:
					reason === null
						? text
						: intl.formatMessage(agentConversationComposerMessages.withReason, { reason, text }),
			});
		};
		cancelSideQuestion(question.id)
			.then((result) => {
				if (result.kind === 'failed') failed(result.reason);
			})
			.catch(() => failed(null))
			.finally(() => setCancelling(false));
	});
	const answer = useMemo(
		(): ConversationText | null =>
			question.answer === null ? null : { kind: 'inline', text: question.answer },
		[question.answer],
	);
	const cancels = question.canCancel && cancelSideQuestion !== undefined;
	const cancelButton = cancels ? (
		<Button disabled={cancelling} size='xs' variant='ghost' onClick={cancel}>
			{intl.formatMessage(messages.sideCancel)}
		</Button>
	) : null;
	let body: ReactNode;
	switch (question.state) {
		case 'waiting':
			body = (
				<p className={styles['pending']} role='status'>
					{intl.formatMessage(messages.sideWaiting)}
					{cancelButton}
				</p>
			);
			break;
		case 'answering':
			body = (
				<p className={styles['pending']} role='status'>
					<BusyIcon />
					{intl.formatMessage(messages.sideAnswering)}
					{cancelButton}
				</p>
			);
			break;
		case 'answered':
			body =
				answer === null ? (
					<p className={styles['status']}>
						{intl.formatMessage(messages.sideAnswerUnshown)}
						{question.answerOnScreen && showScreen !== undefined ? (
							<Button size='xs' variant='ghost' onClick={showScreen}>
								{intl.formatMessage(agentConversationComposerMessages.seeScreen, { agent })}
							</Button>
						) : null}
					</p>
				) : (
					<FoldedMarkdown
						small
						lines={CONVERSATION_LIMITS.summaryLines}
						part='answer'
						row={row}
						text={answer}
					/>
				);
			break;
		case 'unanswered':
			body = <p className={styles['status']}>{intl.formatMessage(messages.sideUnanswered)}</p>;
			break;
	}
	const { answer: words } = question;
	return (
		<div className={styles['root']}>
			{body}
			{notCancelled !== null && notCancelled.state === question.state ? (
				<p className={styles['failure']} role='alert'>
					{notCancelled.text}
				</p>
			) : null}
			{row.newest || words !== null ? (
				<div className={styles['footer']}>
					{row.newest ? (
						<span className={styles['note']}>
							{intl.formatMessage(messages.sideNotSaved, { agent })}
						</span>
					) : null}
					{words === null ? null : (
						<span className={styles['copy']}>
							<CopyButton label={intl.formatMessage(messages.copyAnswer)} text={() => words} />
						</span>
					)}
				</div>
			) : null}
		</div>
	);
}
