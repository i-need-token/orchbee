import { listWorkspaceAreaContexts, type WorkbenchWorkspace } from '../../project-workspace';
import {
	collectPanelLeaves,
	type PanelWebContent,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';

/** Where a web page is in the window: its content, and the Panel, Tab, Area and Workspace holding it. */
export interface WorkbenchWebPagePlace {
	readonly content: PanelWebContent;
	readonly panelId: string;
	readonly tabId: string;
	readonly terminalContextId: string;
	readonly workspaceId: string;
}

/** The web pages of a Workspace, those of its floating window included. */
export function listWorkspaceWebPages(
	runtime: Pick<WorkbenchProjectWorkspaceRuntime, 'getTerminalContext'>,
	workspace: WorkbenchWorkspace,
): WorkbenchWebPagePlace[] {
	return listWorkspaceAreaContexts(workspace).flatMap((terminalContextId) => {
		const tabs =
			runtime.getTerminalContext(terminalContextId)?.panelWorkspaceStore.getSnapshot().tabs ?? [];
		return tabs.flatMap(({ root, tabId }) =>
			collectPanelLeaves(root).flatMap(({ content, id }) =>
				content.kind === 'web'
					? [{ content, panelId: id, tabId, terminalContextId, workspaceId: workspace.id }]
					: [],
			),
		);
	});
}
