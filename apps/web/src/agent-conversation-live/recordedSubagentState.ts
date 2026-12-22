import type { AgentConversation, ConversationSubagentState } from '../agent-conversation-model';

/**
 * How a subagent stands by its own record: at work while its last turn goes on, and then how that turn
 * ended. Null where the record does not say: before its first turn, and once a turn ended with
 * something of its own still in the background, which may set it to work again. Antigravity records
 * an error before it tries again, and tells the conversation that started the subagent once one ended
 * it, so by its record it is at work until then. It stops a subagent whose call the person declined,
 * and tells that conversation only with the person's next message.
 */
export function recordedSubagentState(own: AgentConversation): ConversationSubagentState | null {
	const last = own.entries.filter((entry) => entry.kind === 'turn').at(-1);
	if (last === undefined) return null;
	const item = last.items.at(-1);
	if (own.source === 'antigravity' && item?.kind === 'tool' && item.status === 'denied') {
		return 'stopped';
	}
	if (last.ending === null || last.ending === 'unfinished') return 'running';
	if (own.background.length > 0) return null;
	if (last.ending === 'failed' && own.source === 'antigravity') return 'running';
	switch (last.ending) {
		case 'completed':
			return 'idle';
		case 'failed':
			return 'failed';
		case 'interrupted':
			return 'stopped';
	}
}
