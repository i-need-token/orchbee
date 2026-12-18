import type { AgentConversation } from '../../../../agent-conversation-model';
import { textAtHand, withoutDirectionControls } from '../../../../agent-conversation-policy';

/** How long a title taken from the first message runs before it is cut. */
const TITLE_LENGTH = 120;

/**
 * The title the Agent gave the conversation, or else how the person's first message starts, without
 * the controls that would turn its text around; null before either.
 */
export function conversationTitle(conversation: AgentConversation): string | null {
	if (conversation.title !== null && conversation.title.trim() !== '') {
		return withoutDirectionControls(conversation.title);
	}
	for (const entry of conversation.entries) {
		if (entry.kind !== 'turn' || entry.prompt === null) continue;
		const line = textAtHand(entry.prompt.text).trim().split('\n', 1)[0]?.trim() ?? '';
		if (line !== '') return withoutDirectionControls(line.slice(0, TITLE_LENGTH));
	}
	return null;
}
