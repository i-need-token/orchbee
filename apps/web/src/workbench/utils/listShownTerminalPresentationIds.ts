import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import { listWorkspaceDockedContexts } from '../../project-workspace';
import {
	collectPanelLeaves,
	getDisplayedTerminal,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchFloatingAreaModes } from '../model/WorkbenchFloatingAreaModes';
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
 * Every terminal the person can see in the active Workspace: those its floating windows show, as
 * windows or expanded, and those its docked Areas show unless an expanded window covers them. A
 * window shrunk to picture in picture shows no terminal, nor does a docked Area the window keeps out
 * of view, folded or behind a maximized Area. None where no Workspace is open.
 */
export function listShownTerminalPresentationIds(
	projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime,
	modes: WorkbenchFloatingAreaModes,
	hiddenDockedAreas: WorkbenchHiddenDockedAreas,
): readonly TerminalPresentationId[] {
	const { activeLocation, workspaces } = projectWorkspaceRuntime.getSnapshot();
	const workspace =
		activeLocation.kind === 'workspace'
			? workspaces.find(({ id }) => id === activeLocation.workspaceId)
			: undefined;
	if (workspace === undefined) return [];
	const windows = (workspace.floatingTerminalContextIds ?? []).filter(
		(id) => modes.modeOf(id) !== 'pip',
	);
	const covered = windows.some((id) => modes.modeOf(id) === 'expanded');
	const hidden = hiddenDockedAreas.getSnapshot();
	const docked = covered
		? []
		: listWorkspaceDockedContexts(workspace).filter((id) => !hidden.has(id));
	return [...docked, ...windows]
		.flatMap((id) => {
			const context = projectWorkspaceRuntime.getTerminalContext(id);
			return context === null ? [] : [context];
		})
		.flatMap(shownIn);
}
