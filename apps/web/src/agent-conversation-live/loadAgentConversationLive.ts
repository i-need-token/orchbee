import type { AgentConversationLiveModule } from './agent-conversation-live-contract';

/**
 * The only entry to the live conversation's parts, with the conversation view and the record readers
 * they hold. They load as their own chunk the first time a Panel shows a conversation, so a window
 * that shows none never evaluates them.
 */
export function loadAgentConversationLive(): Promise<AgentConversationLiveModule> {
	return import('./agent-conversation-live-module').then(
		(loaded) => loaded.agentConversationLiveModule,
	);
}
