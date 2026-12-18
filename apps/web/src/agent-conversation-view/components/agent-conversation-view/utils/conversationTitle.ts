import type { AgentConversation } from '../../../../agent-conversation-model';
import { textAtHand, withoutDirectionControls } from '../../../../agent-conversation-policy';

/** How long a title taken from the first message runs before it is cut. */
const TITLE_LENGTH = 120;

/**
 * The title the Agent gave the conversation, or else how the person's first message starts, without
 * the controls that would turn its text around; null before either. A command of the Agent's, such
 * as `/hooks`, says nothing about the conversation and never names it.
 */
export function conversationTitle(conversation: AgentConversation): string | null {
	if (conversation.title !== null && conversation.title.trim() !== '') {
		return withoutDirectionControls(conversation.title);
	}
	for (const entry of conversation.entries) {
		if (entry.kind !== 'turn' || entry.prompt === null || entry.prompt.via === 'command') continue;
		const line = textAtHand(entry.prompt.text).trim().split('\n', 1)[0]?.trim() ?? '';
		if (line !== '') return withoutDirectionControls(line.slice(0, TITLE_LENGTH));
	}
	return null;
}
