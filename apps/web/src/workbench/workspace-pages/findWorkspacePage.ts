import { findWorkbenchWorkspace, listWorkspaceAreaContexts } from '../../project-workspace';
import { collectPanelLeaves } from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchWorkspacePageOpened } from '../types/workbench-workspace-page';

/** The pages a Workspace has at most one of. */
export type WorkspacePageKind = 'processes' | 'usage';

/** Where a Workspace's page of a kind is; null while it has none. */
export function findWorkspacePage(
	runtime: Pick<WorkbenchProjectWorkspaceRuntime, 'getSnapshot' | 'getTerminalContext'>,
	workspaceId: string,
	kind: WorkspacePageKind,
): WorkbenchWorkspacePageOpened | null {
	const workspace = findWorkbenchWorkspace(runtime.getSnapshot(), workspaceId);
	if (workspace === undefined) return null;
	for (const terminalContextId of listWorkspaceAreaContexts(workspace)) {
		const context = runtime.getTerminalContext(terminalContextId);
		for (const tab of context?.panelWorkspaceStore.getSnapshot().tabs ?? []) {
			for (const { content, id } of collectPanelLeaves(tab.root)) {
				if (content.kind === kind) {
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
