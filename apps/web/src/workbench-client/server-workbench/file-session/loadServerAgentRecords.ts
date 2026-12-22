import type { FollowServerAgentRecord } from '../ServerAgentConversations';

/**
 * The only entry to following Agents' records. It loads with the files contract as its own chunk,
 * where a window shows Agent conversations, so no other window evaluates them.
 */
export function loadServerAgentRecords(): Promise<FollowServerAgentRecord> {
	return import('./ServerConversationRecord').then(
		({ ServerConversationRecord }) =>
			(options) =>
				new ServerConversationRecord(options),
	);
}
