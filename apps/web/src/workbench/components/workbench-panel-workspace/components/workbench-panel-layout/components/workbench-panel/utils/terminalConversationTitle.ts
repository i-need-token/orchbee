import type { ConversationHeading } from '../../../../../../../../agent-conversation-view';
import type { TerminalPresentation } from '../../../../../model/panel-workspace-state';

/**
 * The title of the conversation the Agent in a terminal holds, which names the terminal in its header
 * in both modes, as it names its Tab, unless the person named the terminal; null for none. While the
 * conversation shows, the title the Session sent last of it, or that this window reads from it, stands
 * in where the Session sends none, and stays in this window.
 */
export function terminalConversationTitle(
	{ conversationTitle, customTitle, shownConversation }: TerminalPresentation,
	heading: ConversationHeading | null,
): string | null {
	if (customTitle !== undefined) return null;
	return conversationTitle ?? shownConversation?.title ?? heading?.title ?? null;
}
