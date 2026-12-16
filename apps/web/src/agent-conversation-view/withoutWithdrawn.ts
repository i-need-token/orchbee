import type {
	AgentConversation,
	ConversationEntry,
	ConversationItem,
	ConversationTurn,
} from '../agent-conversation-model';

function withdrawnMessage(item: ConversationItem, withdrawn: ReadonlySet<string>): boolean {
	return (
		item.kind === 'user-message' && item.sending !== null && withdrawn.has(item.sending.localId)
	);
}

/** The turn without the messages taken back; null where nothing of it is left. */
function turnWithout(
	turn: ConversationTurn,
	withdrawn: ReadonlySet<string>,
): ConversationTurn | null {
	const items = turn.items.some((item) => withdrawnMessage(item, withdrawn))
		? turn.items.filter((item) => !withdrawnMessage(item, withdrawn))
		: turn.items;
	const prompt =
		turn.prompt !== null && withdrawnMessage(turn.prompt, withdrawn) ? null : turn.prompt;
	if (prompt === turn.prompt && items === turn.items) return turn;
	return prompt === null && items.length === 0 ? null : { ...turn, items, prompt };
}

/**
 * The conversation without the messages the person took back into the input box before the Agent
 * confirmed them. Those are the last a view sent, so only the conversation's last turns are looked at;
 * it is the same object where none is taken back.
 */
export function withoutWithdrawn(
	conversation: AgentConversation,
	withdrawn: ReadonlySet<string>,
): AgentConversation {
	if (withdrawn.size === 0) return conversation;
	const { entries } = conversation;
	let start = entries.length;
	// A message not yet confirmed is in the turn under way or starts a turn after it.
	while (start > 0 && entries.length - start < 2 && entries[start - 1]?.kind === 'turn') start -= 1;
	const tail: ConversationEntry[] = [];
	let changed = false;
	for (const entry of entries.slice(start)) {
		if (entry.kind !== 'turn') {
			tail.push(entry);
			continue;
		}
		const turn = turnWithout(entry, withdrawn);
		if (turn !== entry) changed = true;
		if (turn !== null) tail.push(turn);
	}
	return changed
		? { ...conversation, entries: [...entries.slice(0, start), ...tail] }
		: conversation;
}
