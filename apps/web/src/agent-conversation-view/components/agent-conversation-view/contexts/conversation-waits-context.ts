import { createContext, useContext } from 'react';

import type { ConversationWaits } from '../../../../agent-conversation-policy';

const NO_WAITS: ConversationWaits = { since: null, subagents: new Map() };

/**
 * What the conversation waits on the person for, which changes as requests come and go while the
 * rows stay as they are.
 */
export const ConversationWaitsContext = createContext<ConversationWaits>(NO_WAITS);

export function useConversationWaits(): ConversationWaits {
	return useContext(ConversationWaitsContext);
}
