import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	agentConversationComposerMessages,
	useOrchbeeIntl,
	type MessageDescriptor,
} from '@orchbee/i18n';
import { Button, ProductIcon, type ProductIconName } from '@orchbee/ui/components';
import { memo, useId, useState, useSyncExternalStore, type ReactNode } from 'react';

import type { BackgroundTask } from '../../../../../../../agent-conversation-model';
import type {
	ConversationActionResult,
	ConversationActions,
} from '../../../../../../agent-conversation-view-ports';
import type { ConversationClock } from '../../../../../../ConversationClock';
import { formatDuration } from '../../../../utils/conversation-format';
import type { ComposerHost } from '../../types/dock-parts';
import styles from './BackgroundList.module.css';

interface BackgroundListProps {
	readonly tasks: readonly BackgroundTask[];
	readonly host: Pick<ComposerHost, 'clock' | 'ports'>;
	/** Brings the step that started a task into sight. */
	readonly revealItem: (itemId: string) => void;
	/** Stops a task the Agent lets be stopped; null where nothing here can. */
	readonly stopTask: ConversationActions['stopBackground'] | null;
	/** A task the person asked to stop did not, with the Agent's reason where it gave one. */
	readonly onStopFailed?: ((task: BackgroundTask, reason: string | null) => void) | undefined;
}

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

/** How long a task under way has run, which moves on with the clock. */
function RunTime({
	clock,
	since,
}: {
	readonly clock: ConversationClock;
	readonly since: number;
}): ReactNode {
	const intl = useOrchbeeIntl();
	const now = useSyncExternalStore(clock.subscribe, clock.time);
	return formatDuration(intl, Math.max(0, now - since));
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

/**
 * What the Agent started and went on without waiting for, as a line that opens to the tasks: each
 * task's kind, name and state as the Agent last reported it, with the way to the step that started
 * it, a subagent's own conversation, and stopping it where the Agent allows. Nothing for no task.
 */
export const BackgroundList = memo(function BackgroundList({
	host: { clock, ports },
	onStopFailed,
	revealItem,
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
		};
		stopTask(task.id)
			.then(settle)
			.catch(() => settle({ kind: 'failed', reason: null }));
	});
	if (tasks.length === 0) return null;
	return (
		<section className={styles['root']}>
			<button
				aria-controls={open ? listId : undefined}
				aria-expanded={open}
				className={styles['summary']}
				type='button'
				onClick={() => setOpen(!open)}
			>
				{intl.formatMessage(messages.backgroundSummary, { count: tasks.length })}
				<ProductIcon name={open ? 'chevron-down' : 'chevron-right'} size='disclosure' />
			</button>
			{open ? (
				<ul
					aria-label={intl.formatMessage(messages.backgroundLabel)}
					className={styles['list']}
					id={listId}
				>
					{tasks.map((task) => {
						const kind = KINDS[task.kind];
						const { conversation: link, stepId } = task;
						const stoppable = stopTask !== null && task.canStop;
						return (
							<li key={task.id} className={styles['task']}>
								<span className={styles['head']}>
									<span
										aria-label={intl.formatMessage(kind.name)}
										className={styles['kind']}
										role='img'
									>
										<ProductIcon name={kind.icon} />
									</span>
									<span className={styles['title']} dir='auto'>
										{task.title}
									</span>
								</span>
								<span className={styles['state']}>
									<TaskState clock={clock} task={task} />
								</span>
								<span className={styles['actions']}>
									{stepId === null ? null : (
										<Button size='xs' variant='ghost' onClick={() => revealItem(stepId)}>
											{intl.formatMessage(messages.backgroundReveal)}
										</Button>
									)}
									{link === null || stepId === null || !ports.canOpenConversation(link) ? null : (
										<Button
											size='xs'
											variant='ghost'
											onClick={() =>
												ports.openConversation(link, {
													itemId: stepId,
													name: task.title,
													siblings: [],
												})
											}
										>
											{intl.formatMessage(messages.backgroundOpen)}
										</Button>
									)}
									{stoppable && stopping.has(task.id) ? (
										<span className={styles['state']} role='status'>
											{intl.formatMessage(messages.stopping)}
										</span>
									) : null}
									{stoppable && !stopping.has(task.id) ? (
										<Button size='xs' variant='ghost' onClick={() => stop(task)}>
											{intl.formatMessage(messages.stop)}
										</Button>
									) : null}
								</span>
							</li>
						);
					})}
				</ul>
			) : null}
		</section>
	);
});
