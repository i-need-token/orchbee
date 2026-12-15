import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import { findWorkbenchWorkspace } from '../../project-workspace';
import {
	collectPanelLeaves,
	getDisplayedTerminal,
	panelTerminalContents,
	type PanelLeaf,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type {
	WorkbenchProjectWorkspaceRuntime,
	WorkbenchTerminalContext,
} from '../model/WorkbenchProjectWorkspaceRuntime';
import { resolveActiveTerminalPresentationId } from './resolveActiveTerminalPresentationId';

/** The Panels of an Area of Tabs' active Tab, or of all its Tabs. */
function panelsOf(context: WorkbenchTerminalContext, activeOnly: boolean): readonly PanelLeaf[] {
	const { activeTabId } = context.tabModel.getSnapshot();
	return context.panelWorkspaceStore
		.getSnapshot()
		.tabs.filter((tab) => !activeOnly || tab.tabId === activeTabId)
		.flatMap((tab) => collectPanelLeaves(tab.root));
}

/** The first terminal one of `panels` shows. */
function firstShown(panels: readonly PanelLeaf[]): TerminalPresentationId | null {
	for (const panel of panels) {
		const shown = getDisplayedTerminal(panel);
		if (shown !== null) return shown.presentationId;
	}
	return null;
}

/**
 * The terminal a window reopens at in the Workspace it shows, so that it reopens in that Workspace:
 * the one the focused Panel shows; else the first one shown in the active Tab of that Panel's Area
 * of Tabs, then of the docked Area, then of each floating window, a picture in picture's included;
 * else the first one any Panel of the Workspace shows, and last the first one any Panel holds. Null
 * where the Workspace holds no terminal, or no Workspace shows.
 */
export function resolveReopenTerminalPresentationId(
	projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime,
): TerminalPresentationId | null {
	const focused = resolveActiveTerminalPresentationId(projectWorkspaceRuntime);
	if (focused !== null) return focused;
	const state = projectWorkspaceRuntime.getSnapshot();
	const { activeLocation } = state;
	if (activeLocation.kind !== 'workspace') return null;
	const workspace = findWorkbenchWorkspace(state, activeLocation.workspaceId);
	if (workspace === undefined) return null;
	const areas = [workspace.terminalContextId, ...(workspace.floatingTerminalContextIds ?? [])]
		.map((id) => projectWorkspaceRuntime.getTerminalContext(id))
		.filter((context) => context !== null);
	const keyed = projectWorkspaceRuntime.getFocusedTerminalContext()?.terminalContextId;
	const inOrder = [
		...areas.filter((area) => area.terminalContextId === keyed),
		...areas.filter((area) => area.terminalContextId !== keyed),
	];
	for (const area of inOrder) {
		const shown = firstShown(panelsOf(area, true));
		if (shown !== null) return shown;
	}
	const panels = areas.flatMap((area) => panelsOf(area, false));
	const shown = firstShown(panels);
	if (shown !== null) return shown;
	for (const panel of panels) {
		const [held] = panelTerminalContents(panel);
		if (held !== undefined) return held.primaryPresentation.presentationId;
	}
	return null;
}
