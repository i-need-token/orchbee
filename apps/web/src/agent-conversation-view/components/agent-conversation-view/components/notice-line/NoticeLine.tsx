import { agentConversationMessages, useOrchbeeIntl, type IntlShape } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { ConversationNotice } from '../../../../../agent-conversation-model';
import {
	CONVERSATION_LIMITS,
	textAtHand,
	withoutDirectionControls,
} from '../../../../conversation-display-policy';
import type { NoticeRow, TaskNotice, TriggerRow } from '../../../../conversation-rows';
import { useConversationView } from '../../contexts/conversation-view-context';
import { firstLine, lineCount } from '../../utils/conversation-format';
import { FoldedText } from '../folded-text/FoldedText';
import styles from './NoticeLine.module.css';

interface NoticeLineProps {
	readonly row: NoticeRow | TriggerRow;
}

function taskText(intl: IntlShape, task: TaskNotice): ReactNode {
	const messages = agentConversationMessages;
	if (task.kind === 'background') {
		const command = (
			<code key='command' className={styles['code']}>
				{withoutDirectionControls(task.command)}
			</code>
		);
		if (task.state === 'finished')
			return intl.formatMessage(messages.backgroundFinished, { command });
		if (task.state === 'stopped')
			return intl.formatMessage(messages.backgroundStopped, { command });
		return intl.formatMessage(messages.backgroundFailed, { code: task.exitCode ?? '?', command });
	}
	const name = withoutDirectionControls(task.name);
	if (task.state === 'finished') return intl.formatMessage(messages.subagentFinished, { name });
	if (task.state === 'stopped') return intl.formatMessage(messages.subagentStopped, { name });
	return intl.formatMessage(messages.subagentFailed, { name });
}

/** Whether a notice holds more than its line says, which opening it shows. */
function opens(notice: ConversationNotice, task: TaskNotice | null): boolean {
	if (task !== null) return false;
	if (notice.topic === 'recap' || notice.topic === 'command') return true;
	return notice.text.kind === 'deferred' || lineCount(notice.text.text) > 1;
}

/**
 * A line of gray small text for what neither the person nor the Agent said: what started a turn the
 * person did not start, or a notice among the steps. A background task or subagent ending says so in
 * our words; anything else in the Agent's own, its first line until opened.
 */
export function NoticeLine({ row }: NoticeLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { toggle } = useConversationView();
	const notice = row.kind === 'trigger' ? row.trigger.notice : row.notice;
	const task = row.kind === 'trigger' ? row.trigger.task : row.task;
	let text: ReactNode;
	if (task !== null) text = taskText(intl, task);
	else if (notice.topic === 'recap')
		text = intl.formatMessage(agentConversationMessages.noticeRecap);
	else if (notice.topic === 'command')
		text = intl.formatMessage(agentConversationMessages.noticeCommand);
	else text = withoutDirectionControls(firstLine(textAtHand(notice.text)));
	const expandable = opens(notice, task);
	const line = (
		<>
			<ProductIcon
				name={task !== null || row.kind === 'trigger' ? 'bell' : 'info'}
				size='menu-leading'
			/>
			<span className={styles['text']}>{text}</span>
			{expandable ? (
				<ProductIcon name={row.open ? 'chevron-down' : 'chevron-right'} size='disclosure' />
			) : null}
		</>
	);
	return (
		<div className={styles['root']}>
			{expandable ? (
				<button
					aria-expanded={row.open}
					className={styles['line']}
					type='button'
					onClick={() => toggle(row, !row.open)}
				>
					{line}
				</button>
			) : (
				<div className={styles['line']}>{line}</div>
			)}
			{expandable && row.open ? (
				<div className={styles['details']}>
					<FoldedText
						lines={CONVERSATION_LIMITS.messageLines}
						part='all'
						row={row}
						text={notice.text}
					/>
				</div>
			) : null}
		</div>
	);
}
