import type {
	AgentConversation,
	ConversationActivity,
	ConversationCapabilities,
} from '../agent-conversation-model';
import type { ConversationSnapshot } from './agent-conversation-view-ports';

const NO_CAPABILITIES: ConversationCapabilities = {
	answersAfterTurn: false,
	attachesFiles: false,
	attachesImages: false,
	attachmentBytes: null,
	busySendModes: [],
	commands: false,
	mentions: false,
	messagesSubagents: false,
};

/**
 * What a source holds that only shows what happened, as a record read from a file or a replay of
 * one: the conversation, and nothing asked of the person, queued, running in the background, or for
 * them to change.
 */
export function recordedSnapshot(
	conversation: AgentConversation,
	activity: ConversationActivity | null,
	placeholderHeight: number | null,
): ConversationSnapshot {
	return {
		activity,
		background: [],
		capabilities: NO_CAPABILITIES,
		controls: [],
		conversation,
		pending: [],
		placeholderHeight,
		plan: null,
		queue: [],
		usage: null,
	};
}
