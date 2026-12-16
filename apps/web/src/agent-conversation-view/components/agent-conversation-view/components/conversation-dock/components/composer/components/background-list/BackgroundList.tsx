import {
	agentConversationComposerMessages,
	useOrchbeeIntl,
	type MessageDescriptor,
} from '@orchbee/i18n';
import { Button, ProductIcon, type ProductIconName } from '@orchbee/ui/components';
import { memo, useId, useSyncExternalStore, type ReactNode } from 'react';

import type { BackgroundTask } from '../../../../../../../../../agent-conversation-model';
import type { ConversationClock } from '../../../../../../../../ConversationClock';
import { formatDuration } from '../../../../../../utils/conversation-format';
import styles from './BackgroundList.module.css';

/** What can be done with a background task; each where the Agent or the application allows it. */
interface BackgroundActions {
	readonly reveal: (stepId: string) => void;
	/** Opens a subagent's own conversation; null for a task whose conversation cannot open here. */
	readonly open: (task: BackgroundTask) => (() => void) | null;
	readonly stop: ((task: BackgroundTask) => void) | null;
}

interface BackgroundListProps {
	readonly tasks: readonly BackgroundTask[];
	readonly open: boolean;
	readonly onToggle: () => void;
	readonly clock: ConversationClock;
	/** The tasks the person asked to stop that have not stopped. */
	readonly stopping: ReadonlySet<string>;
	readonly actions: BackgroundActions;
}

const messages = agentConversationComposerMessages;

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
 * it, a subagent's own conversation, and stopping it where the Agent allows.
 */
export const BackgroundList = memo(function BackgroundList({
	actions,
	clock,
	onToggle,
	open,
	stopping,
	tasks,
}: BackgroundListProps): ReactNode {
	const intl = useOrchbeeIntl();
	const listId = useId();
	return (
		<section className={styles['root']}>
			<button
				aria-controls={open ? listId : undefined}
				aria-expanded={open}
				className={styles['summary']}
				type='button'
				onClick={onToggle}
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
						const { stepId } = task;
						const openConversation = actions.open(task);
						const { stop } = actions;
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
										<Button size='xs' variant='ghost' onClick={() => actions.reveal(stepId)}>
											{intl.formatMessage(messages.backgroundReveal)}
										</Button>
									)}
									{openConversation === null ? null : (
										<Button size='xs' variant='ghost' onClick={openConversation}>
											{intl.formatMessage(messages.backgroundOpen)}
										</Button>
									)}
									{stop !== null && task.canStop && stopping.has(task.id) ? (
										<span className={styles['state']} role='status'>
											{intl.formatMessage(messages.stopping)}
										</span>
									) : null}
									{stop !== null && task.canStop && !stopping.has(task.id) ? (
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
