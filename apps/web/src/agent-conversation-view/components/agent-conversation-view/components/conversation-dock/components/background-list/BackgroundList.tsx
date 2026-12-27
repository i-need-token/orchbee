import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	agentConversationComposerMessages,
	useOrchbeeIntl,
	type MessageDescriptor,
} from '@orchbee/i18n';
import {
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	type ProductIconName,
} from '@orchbee/ui/components';
import { memo, useId, useState, useSyncExternalStore, type ReactNode } from 'react';

import type { BackgroundTask } from '../../../../../../../agent-conversation-model';
import type {
	ConversationActionResult,
	ConversationActions,
} from '../../../../../../agent-conversation-view-ports';
import type { ConversationClock } from '../../../../../../ConversationClock';
import { backgroundName } from '../../../../utils/backgroundName';
import { formatElapsed } from '../../../../utils/conversation-format';
import type { ComposerHost } from '../../types/dock-parts';
import { DockLine } from '../dock-line/DockLine';
import { LineAction } from '../line-action/LineAction';
import styles from './BackgroundList.module.css';

interface BackgroundListProps {
	readonly tasks: readonly BackgroundTask[];
	readonly host: Pick<ComposerHost, 'clock' | 'ports'>;
	/** Brings the step that started a task into sight. */
	readonly revealItem: (itemId: string) => void;
	/** Shows what a command printed; null where nothing here can. */
	readonly showOutput: ConversationActions['showBackground'] | null;
	/** Stops a task the Agent lets be stopped; null where nothing here can. */
	readonly stopTask: ConversationActions['stopBackground'] | null;
	/** What a task printed did not show, with the Agent's reason where it gave one. */
	readonly onShowFailed?: TaskFailed | undefined;
	/** A task the person asked to stop did not, likewise. */
	readonly onStopFailed?: TaskFailed | undefined;
	/** The button that stopped a task left with the focus. */
	readonly onFocusLost?: (() => void) | undefined;
}

type TaskFailed = (task: BackgroundTask, reason: string | null) => void;

const messages = agentConversationComposerMessages;
const NO_TASKS: ReadonlySet<string> = new Set();

const KINDS: Readonly<
	Record<
		BackgroundTask['kind'],
		{ readonly icon: ProductIconName; readonly name: MessageDescriptor }
	>
> = {
	command: { icon: 'terminal', name: messages.backgroundCommand },
	monitor: { icon: 'target', name: messages.backgroundMonitor },
	schedule: { icon: 'bell', name: messages.backgroundSchedule },
	subagent: { icon: 'agent', name: messages.backgroundSubagent },
};

/** What stands for several tasks in one line: subagents and commands by what they are, others as tasks. */
function severalOf(tasks: readonly BackgroundTask[]): {
	readonly icon: ProductIconName;
	readonly words: MessageDescriptor;
} {
	if (tasks.every(({ kind }) => kind === 'subagent')) {
		return { icon: KINDS.subagent.icon, words: messages.backgroundSubagents };
	}
	const commands = tasks.every(({ kind }) => kind === 'command');
	return {
		icon: KINDS.command.icon,
		words: commands ? messages.backgroundCommands : messages.backgroundSummary,
	};
}

/** How long a task under way has run, which moves on with the clock. */
function RunTime({
	clock,
	since,
}: {
	readonly clock: ConversationClock;
	readonly since: number;
}): ReactNode {
	const now = useSyncExternalStore(clock.subscribe, clock.time);
	return formatElapsed(Math.max(0, now - since));
}

/** What the Agent last reported of a task: how long it has run, when it fires next, or that it waits. */
function TaskState({
	clock,
	task,
}: {
	readonly clock: ConversationClock;
	readonly task: BackgroundTask;
}): ReactNode {
	const intl = useOrchbeeIntl();
	if (task.state === 'unknown') return intl.formatMessage(messages.backgroundUnknown);
	if (task.kind === 'schedule' && task.nextFireAt !== null) {
		return intl.formatMessage(messages.backgroundNextFire, {
			time: intl.formatTime(task.nextFireAt, { hour: 'numeric', minute: '2-digit' }),
		});
	}
	if (task.state === 'waiting') return intl.formatMessage(messages.backgroundWaiting);
	return task.startedAt === null ? null : <RunTime clock={clock} since={task.startedAt} />;
}

/** A task's name, which leads to the step that started it where the conversation shows that. */
function TaskTitle({
	revealItem,
	task,
}: {
	readonly revealItem: (itemId: string) => void;
	readonly task: BackgroundTask;
}): ReactNode {
	const intl = useOrchbeeIntl();
	const { stepId } = task;
	const name = backgroundName(task);
	if (stepId === null) {
		return (
			<span className={styles['title']} dir='auto'>
				{name}
			</span>
		);
	}
	return (
		<Tooltip>
			<TooltipTrigger
				render={<button className={styles['title']} dir='auto' type='button' />}
				onClick={() => revealItem(stepId)}
			>
				{name}
			</TooltipTrigger>
			<TooltipContent>{intl.formatMessage(messages.backgroundStarted)}</TooltipContent>
		</Tooltip>
	);
}

/**
 * What the Agent started and went on without waiting for: one task in a line, several in one that
 * opens to them. Each has its kind, name and state as the Agent last reported it, the name leading to
 * the step that started it, with what a command printed, a subagent's own conversation, and stopping
 * it where the Agent allows. Nothing for no task.
 */
export const BackgroundList = memo(function BackgroundList({
	host: { clock, ports },
	onFocusLost,
	onShowFailed,
	onStopFailed,
	revealItem,
	showOutput,
	stopTask,
	tasks,
}: BackgroundListProps): ReactNode {
	const intl = useOrchbeeIntl();
	const listId = useId();
	const [open, setOpen] = useState(false);
	/** The tasks the person asked to stop that have not stopped. */
	const [stopping, setStopping] = useState(NO_TASKS);
	const stop = useMemoizedFn((task: BackgroundTask) => {
		if (stopTask === null) return;
		setStopping((current) => new Set([...current, task.id]));
		const settle = (result: ConversationActionResult): void => {
			setStopping((current) => new Set([...current].filter((id) => id !== task.id)));
			if (result.kind === 'failed') onStopFailed?.(task, result.reason);
			if (document.activeElement === document.body) onFocusLost?.();
		};
		stopTask(task.id)
			.then(settle)
			.catch(() => settle({ kind: 'failed', reason: null }));
	});
	const show = useMemoizedFn((task: BackgroundTask) => {
		showOutput?.(task.id)
			.then((result) => {
				if (result.kind === 'failed') onShowFailed?.(task, result.reason);
			})
			.catch(() => onShowFailed?.(task, null));
	});
	if (tasks.length === 0) return null;
	const line = (task: BackgroundTask): ReactNode => {
		const kind = KINDS[task.kind];
		const { conversation: link, stepId } = task;
		const stoppable = stopTask !== null && task.canStop;
		const ends = stopping.has(task.id);
		return (
			<DockLine
				actions={
					<>
						<span className={styles['state']} role={ends ? 'status' : undefined}>
							{ends ? (
								intl.formatMessage(messages.stopping)
							) : (
								<TaskState clock={clock} task={task} />
							)}
						</span>
						{showOutput === null || task.kind !== 'command' ? null : (
							<LineAction
								icon='output'
								label={intl.formatMessage(messages.backgroundOutput)}
								onClick={() => show(task)}
							/>
						)}
						{link === null || stepId === null || !ports.canOpenConversation(link) ? null : (
							<LineAction
								icon='go-to-file'
								label={intl.formatMessage(messages.backgroundOpen)}
								onClick={() =>
									ports.openConversation(link, {
										itemId: stepId,
										name: backgroundName(task),
										siblings: [],
									})
								}
							/>
						)}
						{stoppable && !ends ? (
							<LineAction
								icon='stop'
								label={intl.formatMessage(messages.stop)}
								onClick={() => stop(task)}
							/>
						) : null}
					</>
				}
				icon={
					<span aria-label={intl.formatMessage(kind.name)} className={styles['kind']} role='img'>
						<ProductIcon name={kind.icon} />
					</span>
				}
			>
				<TaskTitle revealItem={revealItem} task={task} />
			</DockLine>
		);
	};
	const [only] = tasks;
	if (tasks.length === 1 && only !== undefined) {
		return (
			<section aria-label={intl.formatMessage(messages.backgroundLabel)}>{line(only)}</section>
		);
	}
	const several = severalOf(tasks);
	return (
		<section>
			<DockLine
				icon={<ProductIcon name={several.icon} />}
				toggle={{ controls: listId, onToggle: () => setOpen(!open), open }}
			>
				{intl.formatMessage(several.words, { count: tasks.length })}
			</DockLine>
			{open ? (
				<ul
					aria-label={intl.formatMessage(messages.backgroundLabel)}
					className={styles['list']}
					id={listId}
				>
					{tasks.map((task) => (
						<li key={task.id}>{line(task)}</li>
					))}
				</ul>
			) : null}
		</section>
	);
});
