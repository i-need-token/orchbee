import type {
	AgentConversation,
	ConversationUserMessage,
} from '../../../../../../../../agent-conversation-model';

/** How many of the person's last messages the input box recalls. */
const RECALLED = 50;
/** How many entries back the input box looks for them, so a long conversation costs no more. */
const LOOKED_AT = 400;

function typedText(message: ConversationUserMessage | null): string | null {
	if (message === null || message.text.kind !== 'inline') return null;
	// A shell command the person ran through the Agent is not a message to send again as it reads.
	if (message.via === 'shell') return null;
	return message.text.text.trim() === '' ? null : message.text.text;
}

/** The messages the person typed into the conversation, queued ones included, the last first, each once. */
export function sentHistory(conversation: AgentConversation): readonly string[] {
	const texts: string[] = [];
	const add = (text: string | null): void => {
		if (text !== null && !texts.includes(text)) texts.push(text);
	};
	const { entries } = conversation;
	for (let index = entries.length - 1; index >= 0; index -= 1) {
		if (texts.length >= RECALLED || entries.length - index > LOOKED_AT) break;
		const entry = entries[index];
		if (entry?.kind !== 'turn') continue;
		for (let item = entry.items.length - 1; item >= 0; item -= 1) {
			const candidate = entry.items[item];
			if (candidate?.kind === 'user-message') add(typedText(candidate));
		}
		add(typedText(entry.prompt));
	}
	return texts;
}
