import { listWorkspaceAreaContexts } from '../../project-workspace';
import type {
	WorkbenchProjectWorkspaceRuntime,
	WorkbenchTerminalContext,
} from './WorkbenchProjectWorkspaceRuntime';

/** The Area of Tabs that holds a Tab, docked or floating, in any Workspace; null once none does. */
export function findWorkbenchTabArea(
	runtime: Pick<WorkbenchProjectWorkspaceRuntime, 'getSnapshot' | 'getTerminalContext'>,
	tabId: string,
): WorkbenchTerminalContext | null {
	for (const workspace of runtime.getSnapshot().workspaces) {
		for (const terminalContextId of listWorkspaceAreaContexts(workspace)) {
			const context = runtime.getTerminalContext(terminalContextId);
			if (context?.tabModel.getSnapshot().tabs.some((tab) => tab.id === tabId) === true) {
				return context;
			}
		}
	}
	return null;
}
