import type { WorkbenchConversationProvider } from '../types/workbench-agent-conversations';

/**
 * The providers by the label the Server reports for each, for the Agents whose conversation a person
 * can hold in a Panel. The ones whose record a Panel could only show are left out.
 */
const CONVERSATION_PROVIDERS: ReadonlyMap<string, WorkbenchConversationProvider> = new Map([
	['agy', 'antigravity'],
]);

/** The provider whose conversation a Panel shows for an Agent's reported label; null for others. */
export function workbenchConversationProvider(agent: string): WorkbenchConversationProvider | null {
	return CONVERSATION_PROVIDERS.get(agent) ?? null;
}
