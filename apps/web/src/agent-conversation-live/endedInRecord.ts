import type { ConversationTurn } from '../agent-conversation-model';

/** Whether the record itself says that a turn is over; an error in it may be tried again after. */
export function endedInRecord({ ending }: ConversationTurn): boolean {
	return ending === 'completed' || ending === 'interrupted';
}
