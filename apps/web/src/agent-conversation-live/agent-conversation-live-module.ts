import {
	AGENT_OWN_SETTING,
	AgentConversationView,
	conversationShortcutAction,
} from '../agent-conversation-view';
import { SharedTranscriptClient } from '../agent-transcripts';
import type {
	AgentConversationLiveModule,
	LiveConversation,
	LiveConversationOptions,
} from './agent-conversation-live-contract';
import { AgentConversationLive } from './components/agent-conversation-live/AgentConversationLive';
import { inputActions } from './inputActions';
import { inputCapabilities } from './inputCapabilities';
import { openRequestCards } from './openRequestCards';
import { RecordConversation } from './RecordConversation';
import { refusalText, reopenRefusalText } from './refusal-text';

/** The root of the chunk: nothing outside this module reaches its parts statically. */
export const agentConversationLiveModule: AgentConversationLiveModule = {
	AgentConversationLive,
	AgentConversationView,
	agentOwnSetting: AGENT_OWN_SETTING,
	inputActions,
	inputCapabilities,
	isInterrupt: (event, platform) =>
		conversationShortcutAction(event, platform, true) === 'interrupt',
	openLiveConversation: (options: LiveConversationOptions): LiveConversation =>
		new RecordConversation(options),
	openRecordReader: () => new SharedTranscriptClient(),
	openRequestCards,
	refusalText,
	reopenRefusalText,
};
