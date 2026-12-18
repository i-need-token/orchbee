import { useOrchbeeIntl } from '@orchbee/i18n';

import { useConversationView } from '../contexts/conversation-view-context';
import { agentName } from '../utils/agentName';

/** The name of the Agent whose conversation the view shows, as a row's words name it. */
export function useAgentName(): string {
	const intl = useOrchbeeIntl();
	return agentName(intl, useConversationView().source);
}
