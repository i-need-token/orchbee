import { listWorkspaceAreaContexts } from '../../project-workspace';
import {
	collectPanelLeaves,
	findPanel,
	type PanelLeaf,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchAuthorityClosure } from '../types/workbench-authority';
import type { WorkbenchProjectWorkspaceRuntime } from './WorkbenchProjectWorkspaceRuntime';

/**
 * The Panels of this window's layout whose content a close removes: the one a Panel's close names,
 * or a content's close while it shows that content, but none for a child terminal's; every Panel of
 * the Tabs a Tab close names; and every Panel of every Area of the Workspaces a Workspace's or
 * Project's close removes.
 */
export function listClosedPanels(
	runtime: Pick<WorkbenchProjectWorkspaceRuntime, 'getSnapshot' | 'getTerminalContext'>,
	closure: WorkbenchAuthorityClosure,
): readonly PanelLeaf[] {
	const tabs = (terminalContextId: string) =>
		runtime.getTerminalContext(terminalContextId)?.panelWorkspaceStore.getSnapshot().tabs ?? [];
	switch (closure.type) {
		case 'content-close':
		case 'content-close-if-idle':
		case 'panel-close':
		case 'panel-close-if-idle': {
			if ('presentationId' in closure && closure.presentationId !== undefined) return [];
			const tab = tabs(closure.terminalContextId).find(({ tabId }) => tabId === closure.tabId);
			const panel = tab === undefined ? null : findPanel(tab.root, closure.panelId);
			if (panel === null) return [];
			if ('contentId' in closure) {
				const { content } = panel;
				return content.kind !== 'terminal' && content.contentId === closure.contentId
					? [panel]
					: [];
			}
			return [panel];
		}
		case 'tabs-close':
		case 'tabs-close-if-idle': {
			const closed = new Set(closure.tabIds);
			return tabs(closure.terminalContextId)
				.filter(({ tabId }) => closed.has(tabId))
				.flatMap(({ root }) => collectPanelLeaves(root));
		}
		case 'workspace-close':
		case 'workspace-close-if-idle':
		case 'project-workspaces-close':
			return runtime
				.getSnapshot()
				.workspaces.filter((workspace) =>
					closure.type === 'project-workspaces-close'
						? workspace.projectId === closure.projectId
						: workspace.id === closure.workspaceId,
				)
				.flatMap((workspace) =>
					listWorkspaceAreaContexts(workspace).flatMap((terminalContextId) =>
						tabs(terminalContextId).flatMap(({ root }) => collectPanelLeaves(root)),
					),
				);
	}
}
