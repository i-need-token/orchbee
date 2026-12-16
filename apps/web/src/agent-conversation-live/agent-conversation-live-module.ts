import type {
	AgentConversationLiveModule,
	LiveConversation,
	LiveConversationOptions,
} from './agent-conversation-live-contract';
import { AgentConversationLive } from './components/agent-conversation-live/AgentConversationLive';
import { RecordConversation } from './RecordConversation';

/** The root of the chunk: nothing outside this module reaches its parts statically. */
export const agentConversationLiveModule: AgentConversationLiveModule = {
	AgentConversationLive,
	openLiveConversation: (options: LiveConversationOptions): LiveConversation =>
		new RecordConversation(options),
};
