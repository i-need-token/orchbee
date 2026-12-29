import type { ConversationActivity } from '../agent-conversation-model';
import { agentAway } from './agentAway';

/** Whether nothing the person does reaches the Agent now: it is away, or its machine out of reach. */
export function agentOutOfReach(state: ConversationActivity['state'] | null): boolean {
	return agentAway(state) || state === 'disconnected';
}
