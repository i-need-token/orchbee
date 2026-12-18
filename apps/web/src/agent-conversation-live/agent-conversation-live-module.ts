import { AGENT_OWN_SETTING, AgentConversationView } from '../agent-conversation-view';
import type {
	AgentConversationLiveModule,
	LiveConversation,
	LiveConversationOptions,
} from './agent-conversation-live-contract';
import { AgentConversationLive } from './components/agent-conversation-live/AgentConversationLive';
import { LiveRequests } from './LiveRequests';
import { RecordConversation } from './RecordConversation';
import { refusalText } from './refusalText';

/** The root of the chunk: nothing outside this module reaches its parts statically. */
export const agentConversationLiveModule: AgentConversationLiveModule = {
	AgentConversationLive,
	AgentConversationView,
	agentOwnSetting: AGENT_OWN_SETTING,
	openLiveConversation: (options: LiveConversationOptions): LiveConversation =>
		new RecordConversation(options),
	// No conversation shows yet to leave a line in about what the screen moved on from.
	openRequestCards: (act, changed, trust) => new LiveRequests(act, changed, () => undefined, trust),
	refusalText,
};
