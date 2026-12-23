import type { ConversationElsewhere } from '../../../../../../../../agent-conversation-view';
import type { WorkbenchConversationPlace } from '../../../../../../../types/workbench-agent-conversations';
import type { WorkbenchPanelAgentConversations } from '../../../../../../../types/workbench-panel-agent-conversations';

/** The place another run of an Agent has a conversation open in, as its view takes it, with the way there. */
export function conversationElsewhere(
	place: WorkbenchConversationPlace,
	show: WorkbenchPanelAgentConversations['showConversation'],
): ConversationElsewhere {
	return { show: place.kind === 'outside' ? null : () => show(place.presentationId) };
}
