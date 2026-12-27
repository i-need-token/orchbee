import type {
	AgentConversation,
	ConversationTurn,
	ConversationUserMessage,
} from '../../agent-conversation-model';

function userMessage(id: string, text: string): ConversationUserMessage {
	return {
		files: [],
		id,
		images: [],
		kind: 'user-message',
		output: null,
		outputBefore: 0,
		parts: [],
		planned: false,
		running: false,
		sending: null,
		text: { kind: 'inline', text },
		time: null,
		via: 'typed',
	};
}

export function turn(id: string, text: string): ConversationTurn {
	return {
		continued: false,
		durationMs: null,
		ending: 'completed',
		id: `t${id}`,
		items: [],
		kind: 'turn',
		prompt: userMessage(id, text),
		startedAt: null,
		unrecognized: [],
	};
}

/** A record whose turns each start with one of `texts`, ids by position, as a record's lines are. */
export function record(texts: readonly string[], truncatedStart = false): AgentConversation {
	return {
		background: [],
		context: null,
		entries: texts.map((text, index) => turn(String(index), text)),
		id: 'conversation',
		lastStep: null,
		nextMessage: null,
		parent: null,
		pullRequest: null,
		source: 'antigravity',
		title: null,
		truncatedStart,
		workspace: null,
	};
}

/** The person's messages the conversation shows, in order, those not confirmed yet marked. */
export function shownMessages(conversation: AgentConversation): string[] {
	const shown: string[] = [];
	for (const entry of conversation.entries) {
		if (entry.kind !== 'turn') continue;
		for (const item of [entry.prompt, ...entry.items]) {
			if (item?.kind !== 'user-message' || item.text.kind !== 'inline') continue;
			shown.push(item.sending === null ? item.text.text : `${item.text.text} (sending)`);
		}
	}
	return shown;
}
