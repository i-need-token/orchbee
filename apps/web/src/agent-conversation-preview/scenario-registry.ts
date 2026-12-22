import { agentConversationPreviewMessages, type MessageDescriptor } from '@orchbee/i18n';

import { agentPageScenarios } from './agent-page-scenarios';
import { composerScenarios } from './composer-scenarios';
import { conversationScenarios } from './conversation-scenarios';
import { diagramScenarios } from './diagram-scenarios';
import type { PreviewScenario, PreviewScenarioArea } from './preview-scenario';
import { requestScenarios } from './request-scenarios';
import { startScenarios } from './start-scenarios';

/** The groups of scenarios in the order the page lists them, each with its heading. */
export const SCENARIO_AREAS: readonly {
	readonly area: PreviewScenarioArea;
	readonly title: MessageDescriptor;
}[] = [
	{ area: 'approval', title: agentConversationPreviewMessages.scenarioAreaApproval },
	{ area: 'question', title: agentConversationPreviewMessages.scenarioAreaQuestion },
	{ area: 'async-question', title: agentConversationPreviewMessages.scenarioAreaAsyncQuestion },
	{ area: 'plan', title: agentConversationPreviewMessages.scenarioAreaPlan },
	{ area: 'composer', title: agentConversationPreviewMessages.scenarioAreaComposer },
	{ area: 'agent-page', title: agentConversationPreviewMessages.scenarioAreaPage },
	{ area: 'running', title: agentConversationPreviewMessages.scenarioAreaRunning },
	{ area: 'conversation', title: agentConversationPreviewMessages.scenarioAreaConversation },
];

export const PREVIEW_SCENARIOS: readonly PreviewScenario[] = [
	...requestScenarios,
	...composerScenarios,
	...startScenarios,
	...agentPageScenarios,
	...conversationScenarios,
	...diagramScenarios,
];
