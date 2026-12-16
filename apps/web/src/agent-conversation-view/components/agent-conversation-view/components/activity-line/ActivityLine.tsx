import {
	agentConversationMessages,
	agentConversationRequestsMessages,
	useOrchbeeIntl,
	type IntlShape,
	type MessageDescriptor,
} from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type {
	ActivityPresentation,
	ActivityRow,
	StepKind,
} from '../../../../../agent-conversation-policy';
import { useConversationWaits } from '../../contexts/conversation-waits-context';
import { useConversationTime } from '../../hooks/useConversationTime';
import { useSteadyValue } from '../../hooks/useSteadyValue';
import { formatDuration } from '../../utils/conversation-format';
import { BusyIcon } from '../busy-icon/BusyIcon';
import styles from './ActivityLine.module.css';

interface ActivityLineProps {
	readonly row: ActivityRow;
}

const messages = agentConversationMessages;

/** What the activity line says of a step of each kind under way; working for the kinds it does not name. */
const STEP_ACTIVITY: Readonly<Record<StepKind, MessageDescriptor>> = {
	background: messages.activityWorking,
	change: messages.activityStepChange,
	find: messages.activityStepFind,
	generate: messages.activityStepGenerate,
	image: messages.activityStepImage,
	list: messages.activityStepList,
	message: messages.activityWorking,
	monitor: messages.activityWorking,
	plan: messages.activityWorking,
	read: messages.activityStepRead,
	run: messages.activityStepRun,
	schedule: messages.activityWorking,
	search: messages.activityStepSearch,
	skill: messages.activityWorking,
	stop: messages.activityWorking,
	subagent: messages.activityWorking,
	tool: messages.activityStepTool,
	wait: messages.activityStepWait,
	'web-open': messages.activityStepWebOpen,
	'web-search': messages.activityStepWebSearch,
};

/** What tells one activity from another, so that only a change of it counts as one. */
function activityKey(activity: ActivityPresentation): string {
	switch (activity.kind) {
		case 'agent':
			return `agent:${activity.label}`;
		case 'compacting':
			return 'compacting';
		case 'retrying':
			return `retrying:${String(activity.retry.attempt)}`;
		case 'step':
			return `step:${activity.step}`;
		case 'subagents':
			return `subagents:${String(activity.count)}`;
		case 'thinking':
			return `thinking:${activity.heading ?? ''}`;
		case 'stopping':
		case 'unknown':
		case 'waiting':
		case 'working':
		case 'writing':
			return activity.kind;
	}
}

function retryText(
	intl: IntlShape,
	{ retry }: Extract<ActivityPresentation, { kind: 'retrying' }>,
	now: number,
): string {
	const seconds = Math.ceil((retry.at - now) / 1000);
	const { attempt, attempts } = retry;
	if (seconds <= 0) {
		return attempts === null
			? intl.formatMessage(messages.activityRetryNowOpen, { attempt })
			: intl.formatMessage(messages.activityRetryNow, { attempt, attempts });
	}
	return attempts === null
		? intl.formatMessage(messages.activityRetryInOpen, { attempt, seconds })
		: intl.formatMessage(messages.activityRetryIn, { attempt, attempts, seconds });
}

/** What the Agent is doing, in the line's words; null for what says its own time, as a retry. */
function activityText(intl: IntlShape, activity: ActivityPresentation): string {
	switch (activity.kind) {
		case 'agent':
			return activity.label;
		case 'compacting':
			return intl.formatMessage(messages.activityCompacting);
		case 'step':
			return intl.formatMessage(STEP_ACTIVITY[activity.step]);
		case 'stopping':
			return intl.formatMessage(messages.activityStopping);
		case 'subagents':
			return intl.formatMessage(messages.activitySubagents, { count: activity.count });
		case 'thinking':
			return activity.heading === null
				? intl.formatMessage(messages.activityThinking)
				: intl.formatMessage(messages.activityThinkingHeading, { heading: activity.heading });
		case 'unknown':
			return intl.formatMessage(messages.activityUnknown);
		case 'waiting':
			return intl.formatMessage(messages.activityWaiting);
		case 'working':
		case 'retrying':
			return intl.formatMessage(messages.activityWorking);
		case 'writing':
			return intl.formatMessage(messages.activityWriting);
	}
}

/**
 * The last line of a turn under way: a spinner, what the Agent is doing now, and how long the turn
 * has gone on, or while the Agent waits for the person, how long it has waited. Each state shows for
 * a moment at least, so that steps that come fast do not make it flicker.
 */
export function ActivityLine({ row }: ActivityLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const now = useConversationTime();
	const waits = useConversationWaits();
	const activity = useSteadyValue(row.activity, activityKey(row.activity));
	const waiting = activity.kind === 'waiting';
	// What waits for the person counts from when the oldest request came, not from the turn's start.
	const since = waiting ? waits.since : row.since;
	const elapsed = since === null ? null : now - since;
	let text: ReactNode;
	if (activity.kind === 'retrying') {
		text = retryText(intl, activity, now);
	} else {
		const words = activityText(intl, activity);
		// A state that is not work under way, as one nobody can know, has no time to count.
		text =
			elapsed === null ||
			elapsed < 1000 ||
			activity.kind === 'unknown' ||
			activity.kind === 'stopping'
				? words
				: intl.formatMessage(
						waiting ? agentConversationRequestsMessages.activityWaited : messages.activityLine,
						{
							activity: words,
							duration: (
								<span key='duration' className={styles['time']}>
									{formatDuration(intl, elapsed)}
								</span>
							),
						},
					);
	}
	return (
		<div className={styles['root']} data-waiting={waiting ? '' : undefined}>
			<BusyIcon />
			<span className={styles['text']}>{text}</span>
		</div>
	);
}
