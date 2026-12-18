import {
	agentConversationMessages,
	useOrchbeeIntl,
	workbenchMessages,
	type IntlShape,
} from '@orchbee/i18n';
import { ProductIcon, type ProductIconName } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type {
	ConversationNotice,
	ConversationNoticeTopic,
} from '../../../../../agent-conversation-model';
import {
	CONVERSATION_LIMITS,
	type NoticeRow,
	type TaskNotice,
	textAtHand,
	type TriggerRow,
	withoutDirectionControls,
} from '../../../../../agent-conversation-policy';
import { useConversationView } from '../../contexts/conversation-view-context';
import { useAgentName } from '../../hooks/useAgentName';
import { firstLine, lineCount } from '../../utils/conversation-format';
import { FoldedMarkdown } from '../folded-markdown/FoldedMarkdown';
import { FoldedText } from '../folded-text/FoldedText';
import styles from './NoticeLine.module.css';

interface NoticeLineProps {
	readonly row: NoticeRow | TriggerRow;
}

const ICONS: Readonly<Record<ConversationNoticeTopic, ProductIconName>> = {
	'auto-allow-stopped': 'keyboard',
	command: 'terminal',
	goal: 'target',
	hook: 'tools',
	message: 'output',
	recap: 'history',
	restarted: 'stop',
	schedule: 'bell',
	'subagents-stopped': 'stop',
	system: 'info',
	task: 'bell',
};

const messages = agentConversationMessages;

function backgroundText(
	intl: IntlShape,
	task: Extract<TaskNotice, { kind: 'background' }>,
	code: (text: string) => ReactNode,
): ReactNode {
	const command = task.command === null ? null : code(withoutDirectionControls(task.command));
	switch (task.state) {
		case 'finished':
			return command === null
				? intl.formatMessage(messages.backgroundFinishedUnnamed)
				: intl.formatMessage(messages.backgroundFinished, { command });
		case 'stopped':
			return command === null
				? intl.formatMessage(messages.backgroundStoppedUnnamed)
				: intl.formatMessage(messages.backgroundStopped, { command });
		case 'failed': {
			const exitCode = task.exitCode ?? '?';
			return command === null
				? intl.formatMessage(messages.backgroundFailedUnnamed, { code: exitCode })
				: intl.formatMessage(messages.backgroundFailed, { code: exitCode, command });
		}
	}
}

function subagentText(intl: IntlShape, task: Extract<TaskNotice, { kind: 'subagent' }>): string {
	const name = task.name === null || task.name === '' ? null : withoutDirectionControls(task.name);
	switch (task.state) {
		case 'finished':
			return name === null
				? intl.formatMessage(messages.subagentFinishedUnnamed)
				: intl.formatMessage(messages.subagentFinished, { name });
		case 'stopped':
			return name === null
				? intl.formatMessage(messages.subagentStoppedUnnamed)
				: intl.formatMessage(messages.subagentStopped, { name });
		case 'failed':
			return name === null
				? intl.formatMessage(messages.subagentFailedUnnamed)
				: intl.formatMessage(messages.subagentFailed, { name });
	}
}

function messageText(intl: IntlShape, task: Extract<TaskNotice, { kind: 'message' }>): string {
	if (task.from === 'main') return intl.formatMessage(messages.triggerMessageMain);
	const name = task.name === null || task.name === '' ? null : task.name;
	return name === null
		? intl.formatMessage(messages.triggerMessage)
		: intl.formatMessage(messages.triggerMessageNamed, { name });
}

function goalText(intl: IntlShape, notice: ConversationNotice): string {
	const goal = withoutDirectionControls(firstLine(textAtHand(notice.text)));
	switch (notice.goal) {
		case 'active':
			return intl.formatMessage(messages.noticeGoalActive, { goal });
		case 'paused':
			return intl.formatMessage(messages.noticeGoalPaused, { goal });
		case 'complete':
			return intl.formatMessage(messages.noticeGoalComplete, { goal });
		case null:
			return intl.formatMessage(messages.noticeGoal, { goal });
	}
}

/**
 * What a notice says in our words where its topic has them, naming the Agent `agent`; the Agent's own
 * first line otherwise.
 */
function noticeText(
	intl: IntlShape,
	notice: ConversationNotice,
	code: (text: string) => ReactNode,
	agent: string,
): ReactNode {
	switch (notice.topic) {
		case 'auto-allow-stopped':
			return intl.formatMessage(workbenchMessages.agentConfirmationStopped);
		case 'recap':
			return intl.formatMessage(messages.noticeRecap);
		case 'command':
			return notice.command === null
				? intl.formatMessage(messages.noticeCommand)
				: intl.formatMessage(messages.noticeCommandNamed, {
						command: code(withoutDirectionControls(notice.command)),
					});
		case 'hook':
			return intl.formatMessage(messages.noticeHook);
		case 'restarted':
			return intl.formatMessage(messages.noticeRestarted, { agent });
		case 'subagents-stopped':
			return intl.formatMessage(messages.noticeSubagentsStopped);
		case 'goal':
			return goalText(intl, notice);
		case 'message':
			return intl.formatMessage(messages.triggerMessage);
		case 'schedule':
			return intl.formatMessage(messages.triggerSchedule, {
				task: withoutDirectionControls(firstLine(textAtHand(notice.text))),
			});
		case 'system':
		case 'task':
			return withoutDirectionControls(firstLine(textAtHand(notice.text)));
	}
}

/** Whether a notice holds more than its line says, which opening it shows. */
function opens(notice: ConversationNotice, task: TaskNotice | null): boolean {
	if (task !== null) return (notice.task?.result ?? null) !== null;
	switch (notice.topic) {
		case 'command':
		case 'hook':
		case 'message':
		case 'recap':
			return true;
		case 'auto-allow-stopped':
		case 'goal':
		case 'restarted':
		case 'subagents-stopped':
			return false;
		case 'schedule':
		case 'system':
		case 'task':
			return notice.text.kind === 'deferred' || lineCount(notice.text.text) > 1;
	}
}

/**
 * A line of gray small text for what neither the person nor the Agent said: what started a turn the
 * person did not start, or a notice among the steps. A background task or subagent ending, a
 * subagent's message, and the topics we know, say so in our words, with a link to the step that
 * started the task; anything else shows in the Agent's own words, its first line until opened.
 */
export function NoticeLine({ row }: NoticeLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { revealItem, toggle } = useConversationView();
	const agent = useAgentName();
	const notice = row.kind === 'trigger' ? row.trigger.notice : row.notice;
	const task = row.kind === 'trigger' ? row.trigger.task : row.task;
	const code = (text: string): ReactNode => (
		<code key='command' className={styles['code']}>
			{text}
		</code>
	);
	let text: ReactNode;
	if (task === null) text = noticeText(intl, notice, code, agent);
	else if (task.kind === 'background') text = backgroundText(intl, task, code);
	else if (task.kind === 'message') text = messageText(intl, task);
	else text = subagentText(intl, task);
	const expandable = opens(notice, task);
	const source = task?.stepId ?? notice.task?.stepId ?? null;
	const result = notice.task?.result ?? null;
	const line = (
		<>
			<ProductIcon
				name={task !== null || row.kind === 'trigger' ? 'bell' : ICONS[notice.topic]}
				size='menu-leading'
			/>
			<span className={styles['text']}>{text}</span>
			{expandable ? (
				<ProductIcon name={row.open ? 'chevron-down' : 'chevron-right'} size='disclosure' />
			) : null}
		</>
	);
	let details: ReactNode = null;
	if (expandable && row.open) {
		details = (
			<div className={styles['details']}>
				{task !== null && result !== null ? (
					<FoldedMarkdown
						lines={CONVERSATION_LIMITS.messageLines}
						part='all'
						row={row}
						text={result}
					/>
				) : (
					<FoldedText
						lines={CONVERSATION_LIMITS.messageLines}
						part='all'
						row={row}
						text={notice.text}
					/>
				)}
			</div>
		);
	}
	return (
		<div className={styles['root']}>
			<div className={styles['head']}>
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
				{source === null ? null : (
					<button className={styles['source']} type='button' onClick={() => revealItem(source)}>
						{intl.formatMessage(messages.triggerSource)}
					</button>
				)}
			</div>
			{details}
		</div>
	);
}
