import type {
	AgentConversation,
	ConversationTurn,
	ConversationUserMessage,
} from '../agent-conversation-model';

/** The person's messages in a turn, the last one first. */
function messagesBackwards({ items, prompt }: ConversationTurn): ConversationUserMessage[] {
	const sent = items.filter((item) => item.kind === 'user-message').reverse();
	return prompt === null ? sent : [...sent, prompt];
}

/**
 * The record's messages from the person after the one with id `since`, oldest first; null where it is
 * gone. One they went back past stands where they did.
 */
export function userMessagesAfter(
	conversation: AgentConversation,
	since: string | null,
): ConversationUserMessage[] | null {
	const after: ConversationUserMessage[] = [];
	const { entries } = conversation;
	const isSince = ({ id }: ConversationUserMessage): boolean => id === since;
	for (let index = entries.length - 1; index >= 0; index -= 1) {
		const entry = entries[index];
		if (entry?.kind === 'separator') {
			if (entry.turns.some((turn) => messagesBackwards(turn).some(isSince))) return after.reverse();
		} else if (entry !== undefined) {
			for (const message of messagesBackwards(entry)) {
				if (isSince(message)) return after.reverse();
				after.push(message);
			}
		}
	}
	return since === null ? after.reverse() : null;
}

export function lastUserMessage(conversation: AgentConversation): string | null {
	const { entries } = conversation;
	for (let index = entries.length - 1; index >= 0; index -= 1) {
		const entry = entries[index];
		const last = entry?.kind === 'turn' ? messagesBackwards(entry)[0] : undefined;
		if (last !== undefined) return last.id;
	}
	return null;
}
