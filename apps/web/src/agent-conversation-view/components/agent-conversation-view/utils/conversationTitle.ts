import { ownWords, type AgentConversation } from '../../../../agent-conversation-model';
import { textAtHand, withoutDirectionControls } from '../../../../agent-conversation-policy';

/** How long a title taken from the first message runs before it is cut. */
const TITLE_LENGTH = 120;

/**
 * A message that is only a slash command, such as `/compact`: a slash and a name that may hold `-`,
 * `_` and `:`, and nothing else, as the Session tells one. A path, such as `/etc/hosts`, is none.
 */
const BARE_COMMAND = /^\/[\w:-]+$/u;

/**
 * The title the Agent gave the conversation, or else how the person's first message that is more
 * than a slash command starts, without the controls that would turn its text around; null before
 * either, and while the start of the conversation is still to read. A message that shows as a
 * command, such as one Claude Code marks as a command with its arguments, names nothing either.
 */
export function conversationTitle(conversation: AgentConversation): string | null {
	if (conversation.title !== null && conversation.title.trim() !== '') {
		return withoutDirectionControls(conversation.title);
	}
	if (conversation.truncatedStart) return null;
	for (const entry of conversation.entries) {
		if (entry.kind !== 'turn' || entry.prompt === null || entry.prompt.via === 'command') continue;
		const words = ownWords(textAtHand(entry.prompt.text)).trim();
		if (BARE_COMMAND.test(words)) continue;
		const line = words.split('\n', 1)[0]?.trim() ?? '';
		if (line !== '') return withoutDirectionControls(line.slice(0, TITLE_LENGTH));
	}
	return null;
}
