import type { AgentConversation, ConversationTurn } from '../../agent-conversation-model';

/** A conversation of one turn, as a subagent's record holds it. */
export function ownRecord(
	ending: ConversationTurn['ending'],
	items: ConversationTurn['items'] = [],
): AgentConversation {
	return {
		background: [],
		entries: [
			{
				continued: false,
				durationMs: null,
				ending,
				id: 't1',
				items,
				kind: 'turn',
				prompt: null,
				startedAt: null,
				unrecognized: [],
			},
		],
		id: 'subagent',
		parent: null,
		pullRequest: null,
		source: 'antigravity',
		title: null,
		truncatedStart: false,
		workspace: null,
	};
}
