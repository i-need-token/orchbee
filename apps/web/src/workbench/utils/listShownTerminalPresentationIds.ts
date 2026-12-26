import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import { listWorkspaceDockedContexts } from '../../project-workspace';
import {
	collectPanelLeaves,
	getDisplayedTerminal,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchFloatingWindows } from '../model/WorkbenchFloatingWindows';
import type { WorkbenchHiddenDockedAreas } from '../model/WorkbenchHiddenDockedAreas';
import type {
	WorkbenchProjectWorkspaceRuntime,
	WorkbenchTerminalContext,
} from '../model/WorkbenchProjectWorkspaceRuntime';

/** The terminals an Area's active Tab shows, a maximized Panel hiding the others. */
function shownIn(context: WorkbenchTerminalContext): TerminalPresentationId[] {
	const { activeTabId } = context.tabModel.getSnapshot();
	const tab = context.panelWorkspaceStore
		.getSnapshot()
		.tabs.find((each) => each.tabId === activeTabId);
	if (tab === undefined) return [];
	return collectPanelLeaves(tab.root).flatMap((panel) => {
		if (tab.maximizedPanelId !== null && tab.maximizedPanelId !== panel.id) return [];
		const shown = getDisplayedTerminal(panel);
		return shown === null ? [] : [shown.presentationId];
	});
}

/**
 * Every terminal the active Workspace shows: those its docked Areas show, and those its floating
 * window shows while it lies large over the layout. The window has no scrim, so a docked terminal
 * beside it shows as ever; one the window lies over is for who reads the drawn window to leave out.
 * Shrunk to picture in picture, the window shows only a small picture of a terminal, which counts as
 * none, as a docked Area does that is kept out of view, as behind a maximized one. None where no
 * Workspace is open.
 */
export function listShownTerminalPresentationIds(
	projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime,
	floatingWindows: WorkbenchFloatingWindows,
	hiddenDockedAreas: WorkbenchHiddenDockedAreas,
): readonly TerminalPresentationId[] {
	const { activeLocation, workspaces } = projectWorkspaceRuntime.getSnapshot();
	const workspace =
		activeLocation.kind === 'workspace'
			? workspaces.find(({ id }) => id === activeLocation.workspaceId)
			: undefined;
	if (workspace === undefined) return [];
	const { areaId } = floatingWindows.of(workspace.id);
	const hidden = hiddenDockedAreas.getSnapshot();
	const inWindow = areaId !== null && floatingWindows.showsArea(areaId) ? [areaId] : [];
	const docked = listWorkspaceDockedContexts(workspace).filter((id) => !hidden.has(id));
	return [...inWindow, ...docked]
		.flatMap((id) => {
			const context = projectWorkspaceRuntime.getTerminalContext(id);
			return context === null ? [] : [context];
		})
		.flatMap(shownIn);
}
