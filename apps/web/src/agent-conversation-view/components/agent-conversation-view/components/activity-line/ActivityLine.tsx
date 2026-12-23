import { agentConversationMessages, useOrchbeeIntl, type IntlShape } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { ActivityPresentation, ActivityRow } from '../../../../../agent-conversation-policy';
import { useConversationTime } from '../../hooks/useConversationTime';
import { useSteadyValue } from '../../hooks/useSteadyValue';
import { ProcessLine } from '../process-line/ProcessLine';
import { StepLine } from '../step-line/StepLine';

interface ActivityLineProps {
	readonly row: ActivityRow;
}

const messages = agentConversationMessages;

/** What tells one state of the line from another, so that only a change of it counts as one. */
function lineKey({ activity, current }: ActivityRow): string {
	if (current !== null) return `step:${current.step.id}`;
	switch (activity.kind) {
		case 'agent':
			return `agent:${activity.label}`;
		case 'retrying':
			return `retrying:${String(activity.retry.attempt)}`;
		case 'subagents':
			return `subagents:${String(activity.count)}`;
		case 'thinking':
			return `thinking:${activity.heading ?? ''}`;
		case 'compacting':
		case 'stopping':
		case 'unknown':
		case 'waiting':
		case 'writing':
			return activity.kind;
	}
}

function retryText(
	intl: IntlShape,
	activity: Extract<ActivityPresentation, { kind: 'retrying' }>,
	now: number,
): string {
	const { at, attempt, attempts } = activity.retry;
	const reached = activity.reached ? 'yes' : 'no';
	const seconds = Math.ceil((at - now) / 1000);
	if (seconds <= 0) {
		return attempts === null
			? intl.formatMessage(messages.activityRetryNowOpen, { attempt, reached })
			: intl.formatMessage(messages.activityRetryNow, { attempt, attempts, reached });
	}
	return attempts === null
		? intl.formatMessage(messages.activityRetryInOpen, { attempt, reached, seconds })
		: intl.formatMessage(messages.activityRetryIn, { attempt, attempts, reached, seconds });
}

/** What the Agent is doing, in the line's words. */
function activityText(intl: IntlShape, activity: ActivityPresentation, now: number): string {
	switch (activity.kind) {
		case 'agent':
			return activity.label;
		case 'compacting':
			return intl.formatMessage(messages.activityCompacting);
		case 'retrying':
			return retryText(intl, activity, now);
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
		case 'writing':
			return intl.formatMessage(messages.activityWriting);
	}
}

/**
 * The last line of a turn under way, in plain words with no spinner and no time: the step under way,
 * in the present tense, in a line that opens as the step's own does, and otherwise what the Agent is
 * doing, which is thinking where it says nothing else. A step that ends moves into the lines above,
 * and this line says what comes next in its place. Each state shows for a moment at least, so that
 * steps that come fast do not make it flicker.
 */
export function ActivityLine({ row }: ActivityLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const now = useConversationTime();
	const shown = useSteadyValue(row, lineKey(row));
	if (shown.current !== null) return <StepLine row={shown.current} />;
	const { activity } = shown;
	return (
		<ProcessLine
			awaiting={activity.kind === 'waiting'}
			open={null}
			words={activityText(intl, activity, now)}
		/>
	);
}
