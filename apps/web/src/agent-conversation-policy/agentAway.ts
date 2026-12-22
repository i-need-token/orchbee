import type { ConversationActivity } from '../agent-conversation-model';

/** Whether no Agent runs that takes anything from the person: it exited, or starts again after that. */
export function agentAway(state: ConversationActivity['state'] | null): boolean {
	return state === 'ended' || state === 'opening';
}
