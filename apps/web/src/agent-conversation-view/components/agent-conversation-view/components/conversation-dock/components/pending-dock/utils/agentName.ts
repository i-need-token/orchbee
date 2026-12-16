import { agentObservationMessages, type MessageDescriptor } from '@orchbee/i18n';

import type { AgentConversationSource } from '../../../../../../../../agent-conversation-model';

/** The Agent's product name, as an option that writes to its settings names it. */
export function agentName(source: AgentConversationSource): MessageDescriptor {
	if (source === 'claude-code') return agentObservationMessages.providerClaudeCode;
	if (source === 'codex') return agentObservationMessages.providerCodex;
	return agentObservationMessages.providerAntigravityCli;
}
