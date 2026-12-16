import { agentObservationMessages, type IntlShape, type MessageDescriptor } from '@orchbee/i18n';

import type { AgentConversationSource } from '../../../../../../../../agent-conversation-model';

const NAMES: Readonly<Record<AgentConversationSource, MessageDescriptor>> = {
	antigravity: agentObservationMessages.providerAntigravityCli,
	'claude-code': agentObservationMessages.providerClaudeCode,
	codex: agentObservationMessages.providerCodex,
};

/** The Agent's name as the product writes it elsewhere, as "Claude Code". */
export function agentName(intl: IntlShape, source: AgentConversationSource): string {
	return intl.formatMessage(NAMES[source]);
}
