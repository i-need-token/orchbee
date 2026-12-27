import { agentConversationMessages, useOrchbeeIntl, type IntlShape } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { ActivityPresentation, ActivityRow } from '../../../../../agent-conversation-policy';
import { AgentStateGlyph, type AgentStateLook } from '../../../../../agent-state-glyph';
import { useConversationTime } from '../../hooks/useConversationTime';
import { useSteadyValue } from '../../hooks/useSteadyValue';
import { ProcessLine } from '../process-line/ProcessLine';
import { RunningTime } from '../running-time/RunningTime';
import { StepLine } from '../step-line/StepLine';

interface ActivityLineProps {
	readonly row: ActivityRow;
}

const messages = agentConversationMessages;

const WORKING: AgentStateLook = { shape: 'hex', tone: 'working' };
/** The Agent is out of touch, so nothing says that it works. */
const UNKNOWN: AgentStateLook = { shape: 'dot', tone: 'neutral' };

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
		case 'writing':
			return intl.formatMessage(messages.activityWriting);
	}
}

/**
 * The last line of a turn under way, the one place that says it goes on: under the working hexagon
 * that the Agent's row in the Sidebar shows, the step under way, in the present tense, in a line that
 * opens as the step's own does, and otherwise what the Agent is doing, which is thinking where it
 * says nothing else; then how long the turn has gone on. A step that ends moves into the lines
 * above, and this line says what comes next in its place. Each state shows for a moment at least, so
 * that steps that come fast do not make it flicker.
 */
export function ActivityLine({ row }: ActivityLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const now = useConversationTime();
	const shown = useSteadyValue(row, lineKey(row));
	const { activity, current, since } = shown;
	const elapsed = since === null ? null : <RunningTime since={since} />;
	if (current !== null) return <StepLine elapsed={elapsed} row={current} />;
	const unknown = activity.kind === 'unknown';
	return (
		<ProcessLine
			facts={unknown ? null : elapsed}
			icon={<AgentStateGlyph status={unknown ? UNKNOWN : WORKING} />}
			open={null}
			words={activityText(intl, activity, now)}
		/>
	);
}
