import type { NavigationIconView } from '../../navigation-icon';
import { workspaceHoldsArea } from '../../project-workspace';
import type { WorkbenchNavigationIconChoices } from '../types/workbench-navigation-icons';
import { workspaceIconView } from './workbench-navigation-icon-views';
import {
	listWorkbenchNeighborAreas,
	nameWorkbenchArea,
	type WorkbenchNamedArea,
	type WorkbenchNeighborArea,
} from './workbench-neighbor-areas';
import type { WorkbenchProjectWorkspaceRuntime } from './WorkbenchProjectWorkspaceRuntime';

/** What a Move to list of a content or a Tab offers beyond its own Panel or Tab. */
export interface WorkbenchMoveScene {
	/**
	 * The docked Area of Tabs whose sides the list names: the own one, or, from the floating window, the
	 * one this window's keys last acted on, else the first.
	 */
	readonly beside: WorkbenchNamedArea;
	/** Whether the own Area is the floating window's. */
	readonly floating: boolean;
	/** The docked Areas of Tabs beside that one. */
	readonly neighbors: readonly WorkbenchNeighborArea[];
	/** The own Area's Tabs in its Tab row's order, with their titles. */
	readonly tabs: readonly { readonly tabId: string; readonly title: string }[];
	/**
	 * The other Workspaces, whose first Area of Tabs in the layout a content or a Tab can move into, by
	 * name, Project and icon as the Sidebar shows them; a Workspace without an icon of its own has
	 * none here.
	 */
	readonly workspaces: readonly {
		readonly icon: NavigationIconView | null;
		readonly name: string;
		readonly project: string | null;
		readonly terminalContextId: string;
	}[];
}

/** Where a content or a Tab of an Area of Tabs can move, read as its menu opens. */
export function readWorkbenchMoveScene(
	runtime: WorkbenchProjectWorkspaceRuntime,
	terminalContextId: string,
	icons: WorkbenchNavigationIconChoices | null,
): WorkbenchMoveScene | null {
	const { projects, workspaces } = runtime.getSnapshot();
	const workspace = workspaces.find((each) => workspaceHoldsArea(each, terminalContextId));
	const own = runtime.getTerminalContext(terminalContextId);
	if (workspace === undefined || own === null) return null;
	const floating = workspace.floatingTerminalContextId === terminalContextId;
	const beside = floating ? runtime.getCurrentDockedArea(workspace) : terminalContextId;
	return {
		beside: nameWorkbenchArea(runtime, beside),
		floating,
		neighbors: listWorkbenchNeighborAreas(runtime, workspace, beside),
		tabs: own.tabModel.getSnapshot().tabs.map((tab) => ({ tabId: tab.id, title: tab.title })),
		workspaces: workspaces
			.filter((each) => each.id !== workspace.id)
			.map((each) => ({
				icon: workspaceIconView(icons, each, each.name),
				name: each.name,
				project: projects.find((project) => project.id === each.projectId)?.name ?? null,
				terminalContextId: each.terminalContextId,
			})),
	};
}
