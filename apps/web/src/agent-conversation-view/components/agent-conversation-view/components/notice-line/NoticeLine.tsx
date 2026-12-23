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
import { CommandLine } from '../command-line/CommandLine';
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

type BackgroundNotice = Extract<TaskNotice, { kind: 'background' }>;

/**
 * What a background task's line names it by: the words the step that started it said it does, as
 * that step's line names it, or else its command's first line.
 */
function taskName(task: BackgroundNotice, code: (text: string) => ReactNode): ReactNode {
	if (task.description !== null) return task.description;
	return task.command === null ? null : code(firstLine(task.command));
}

function backgroundText(
	intl: IntlShape,
	task: BackgroundNotice,
	code: (text: string) => ReactNode,
): ReactNode {
	const name = taskName(task, code);
	switch (task.state) {
		case 'finished':
			return name === null
				? intl.formatMessage(messages.backgroundFinishedUnnamed)
				: intl.formatMessage(messages.backgroundFinished, { task: name });
		case 'stopped':
			return name === null
				? intl.formatMessage(messages.backgroundStoppedUnnamed)
				: intl.formatMessage(messages.backgroundStopped, { task: name });
		case 'failed': {
			const exitCode = task.exitCode ?? '?';
			return name === null
				? intl.formatMessage(messages.backgroundFailedUnnamed, { code: exitCode })
				: intl.formatMessage(messages.backgroundFailed, { code: exitCode, task: name });
		}
	}
}

/**
 * The command of a background task where its line does not show all of it: named by other words,
 * or longer than the one line it shows.
 */
function commandBehind(task: TaskNotice | null): string | null {
	if (task?.kind !== 'background' || task.command === null) return null;
	return task.description !== null || lineCount(task.command) > 1 ? task.command : null;
}

function subagentText(intl: IntlShape, task: Extract<TaskNotice, { kind: 'subagent' }>): string {
	const { name } = task;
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
	return task.name === null
		? intl.formatMessage(messages.triggerMessage)
		: intl.formatMessage(messages.triggerMessageNamed, { name: task.name });
}

function goalText(intl: IntlShape, notice: ConversationNotice, agent: string): string {
	const goal = withoutDirectionControls(firstLine(textAtHand(notice.text)));
	switch (notice.goal) {
		case 'active':
			return intl.formatMessage(messages.noticeGoalActive, { goal });
		case 'paused':
			return intl.formatMessage(messages.noticeGoalPaused, { goal });
		case 'complete':
			return intl.formatMessage(messages.noticeGoalComplete, { goal });
		case 'unfinished':
			return intl.formatMessage(messages.noticeGoalUnfinished, { agent });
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
			return goalText(intl, notice, agent);
		case 'message':
			return intl.formatMessage(messages.triggerMessage);
		case 'schedule': {
			// To the words the schedule was set with, Antigravity CLI adds how often it fired.
			const words = notice.task?.target?.name ?? firstLine(textAtHand(notice.text));
			return intl.formatMessage(messages.triggerSchedule, {
				task: withoutDirectionControls(words),
			});
		}
		case 'system':
		case 'task':
			return withoutDirectionControls(firstLine(textAtHand(notice.text)));
	}
}

/** Whether a notice holds more than its line says, which opening it shows. */
function opens(notice: ConversationNotice, task: TaskNotice | null): boolean {
	if (task !== null) return (notice.task?.result ?? null) !== null || commandBehind(task) !== null;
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
 * subagent's message, and the topics we know, say so in our words, naming a task or subagent as the
 * step that started it does; anything else shows in the Agent's own words, its first line until
 * opened. Opening a background task's line shows its command, where the line does not, and what it
 * sent back.
 */
export function NoticeLine({ row }: NoticeLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { toggle } = useConversationView();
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
	const command = commandBehind(task);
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
		let said: ReactNode = null;
		if (task === null) {
			said = (
				<FoldedText
					lines={CONVERSATION_LIMITS.messageLines}
					part='all'
					row={row}
					text={notice.text}
				/>
			);
		} else if (result !== null) {
			said = (
				<FoldedMarkdown
					lines={CONVERSATION_LIMITS.messageLines}
					part='all'
					row={row}
					text={result}
				/>
			);
		}
		details = (
			<div className={styles['details']}>
				{command === null ? null : (
					<div className={styles['command']}>
						<CommandLine command={command} />
					</div>
				)}
				{said}
			</div>
		);
	}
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
			{details}
		</div>
	);
}
