import type { WorkbenchConversationProvider } from '../types/workbench-agent-conversations';

/** The providers by the label the Server reports for each, for the Agents a Panel can show. */
const CONVERSATION_PROVIDERS: ReadonlyMap<string, WorkbenchConversationProvider> = new Map([
	['agy', 'antigravity'],
	['claude', 'claude-code'],
	['codex', 'codex'],
]);

/** The provider whose conversation a Panel shows for an Agent's reported label; null for others. */
export function workbenchConversationProvider(agent: string): WorkbenchConversationProvider | null {
	return CONVERSATION_PROVIDERS.get(agent) ?? null;
}
