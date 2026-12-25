import type { ConversationTurn } from '../agent-conversation-model';

/** How much earlier than it was a record may time what it holds, which it times by whole seconds. */
const TIMED_EARLY_MS = 1_000;

/**
 * Whether an earlier run of the Agent left `turn` as it is: the record has nothing of it since the
 * present run started. A turn without a time, or a run without one, counts as the present one's.
 */
export function leftByEarlierRun(
	{ items, startedAt }: ConversationTurn,
	agentStartedAt: number | null,
): boolean {
	const last = items.at(-1)?.time ?? startedAt;
	if (last === null || agentStartedAt === null) return false;
	return last + TIMED_EARLY_MS <= agentStartedAt;
}
