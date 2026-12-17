import type { AgentConversationSource, BackgroundTask } from '../agent-conversation-model';

/**
 * Whether a background task started before the Agent's present run did, and so ended with an earlier
 * one, of which the record may say nothing. Claude Code takes its schedules over from run to run. One
 * without a time, or a run without one, stands as the record leaves it.
 */
export function endedWithEarlierRun(
	{ kind, startedAt }: BackgroundTask,
	source: AgentConversationSource,
	agentStartedAt: number | null,
): boolean {
	if (startedAt === null || agentStartedAt === null || startedAt >= agentStartedAt) return false;
	return kind !== 'schedule' || source !== 'claude-code';
}
