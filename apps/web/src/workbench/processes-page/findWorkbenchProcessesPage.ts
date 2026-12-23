import { findWorkbenchWorkspace, listWorkspaceAreaContexts } from '../../project-workspace';
import { collectPanelLeaves } from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchProcessesContentOpened } from '../types/workbench-processes';

/** Where a Workspace's page of ports and processes is; null while it has none. */
export function findWorkbenchProcessesPage(
	runtime: Pick<WorkbenchProjectWorkspaceRuntime, 'getSnapshot' | 'getTerminalContext'>,
	workspaceId: string,
): WorkbenchProcessesContentOpened | null {
	const workspace = findWorkbenchWorkspace(runtime.getSnapshot(), workspaceId);
	if (workspace === undefined) return null;
	for (const terminalContextId of listWorkspaceAreaContexts(workspace)) {
		const context = runtime.getTerminalContext(terminalContextId);
		for (const tab of context?.panelWorkspaceStore.getSnapshot().tabs ?? []) {
			for (const { content, id } of collectPanelLeaves(tab.root)) {
				if (content.kind === 'processes') {
					return {
						contentId: content.contentId,
						panelId: id,
						tabId: tab.tabId,
						terminalContextId,
					};
				}
			}
		}
	}
	return null;
}
