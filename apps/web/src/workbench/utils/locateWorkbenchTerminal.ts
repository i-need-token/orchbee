import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import {
	collectPanelLeaves,
	getTerminalDisplayTitle,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';

/** Where the Workbench shows one terminal, and the names it shows it by. */
export interface WorkbenchTerminalLocation {
	readonly panelId: string;
	/** A child terminal; absent for the Panel's main terminal. */
	readonly presentationId?: TerminalPresentationId | undefined;
	readonly tabId: string;
	readonly terminalContextId: string;
	/** The name its Panel or bar item shows. */
	readonly title: string;
	/** The name of the Workspace that holds it. */
	readonly workspaceName: string;
}

/** The Workspace, Tab and Panel that show Presentation `presentationId`; null where none does. */
export function locateWorkbenchTerminal(
	projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime,
	presentationId: TerminalPresentationId,
): WorkbenchTerminalLocation | null {
	for (const workspace of projectWorkspaceRuntime.getSnapshot().workspaces) {
		const context = projectWorkspaceRuntime.getTerminalContext(workspace.terminalContextId);
		if (context === null) continue;
		for (const tab of context.panelWorkspaceStore.getSnapshot().tabs) {
			for (const panel of collectPanelLeaves(tab.root)) {
				const primary = panel.primaryPresentation.presentationId === presentationId;
				const terminal = primary
					? panel.primaryPresentation
					: panel.childPresentations.find((child) => child.presentationId === presentationId);
				if (terminal === undefined) continue;
				return {
					panelId: panel.id,
					...(primary ? {} : { presentationId }),
					tabId: tab.tabId,
					terminalContextId: workspace.terminalContextId,
					title: getTerminalDisplayTitle(terminal).trim(),
					workspaceName: workspace.name,
				};
			}
		}
	}
	return null;
}
