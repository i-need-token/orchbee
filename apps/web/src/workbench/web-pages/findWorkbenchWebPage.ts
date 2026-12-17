import { listWorkspaceAreaContexts } from '../../project-workspace';
import {
	collectPanelLeaves,
	type PanelWebContent,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';

/** Where a web page is in the window: its content, and the Panel, Tab, Area and Workspace holding it. */
interface WorkbenchWebPagePlace {
	readonly content: PanelWebContent;
	readonly panelId: string;
	readonly tabId: string;
	readonly terminalContextId: string;
	readonly workspaceId: string;
}

/** The page with this content in any Area of any Workspace the window holds; null where none holds it. */
export function findWorkbenchWebPage(
	runtime: Pick<WorkbenchProjectWorkspaceRuntime, 'getSnapshot' | 'getTerminalContext'>,
	contentId: string,
): WorkbenchWebPagePlace | null {
	for (const workspace of runtime.getSnapshot().workspaces) {
		for (const terminalContextId of listWorkspaceAreaContexts(workspace)) {
			const context = runtime.getTerminalContext(terminalContextId);
			for (const tab of context?.panelWorkspaceStore.getSnapshot().tabs ?? []) {
				for (const panel of collectPanelLeaves(tab.root)) {
					const { content } = panel;
					if (content.kind === 'web' && content.contentId === contentId) {
						return {
							content,
							panelId: panel.id,
							tabId: tab.tabId,
							terminalContextId,
							workspaceId: workspace.id,
						};
					}
				}
			}
		}
	}
	return null;
}
