import { listWorkspaceDockedContexts, workspaceHoldsArea } from '../../project-workspace';
import {
	placeDockedAreasAlike,
	readWorkbenchDockedLayout,
	type WorkbenchAreaPlace,
} from './workbench-docked-layout';
import type { WorkbenchProjectWorkspaceRuntime } from './WorkbenchProjectWorkspaceRuntime';

/** An Area of Tabs a content or a Tab can move into, named as its Tab row shows it now. */
interface WorkbenchMoveArea {
	readonly floating: boolean;
	/** The title of the Tab the Area shows; empty while it holds no Tab. */
	readonly name: string;
	/**
	 * Where a docked Area sits in the layout, while another docked Area in the list has its name;
	 * null otherwise.
	 */
	readonly place: WorkbenchAreaPlace | null;
	readonly terminalContextId: string;
}

/** What a Move to list of a content or a Tab offers beyond its own Panel or Tab. */
export interface WorkbenchMoveScene {
	/** The Workspace's other Areas of Tabs: those in its layout first, then its floating windows. */
	readonly areas: readonly WorkbenchMoveArea[];
	/**
	 * The docked Area of Tabs a new Area stands beside: the own one, or, from a floating window, the
	 * one this window's keys last acted on, else the first.
	 */
	readonly beside: string;
	/** Whether the own Area is a floating window. */
	readonly floating: boolean;
	/** The own Area's Tabs in its Tab row's order, with their titles. */
	readonly tabs: readonly { readonly tabId: string; readonly title: string }[];
	/**
	 * The other Workspaces, whose first Area of Tabs in the layout a content or a Tab can move into, by
	 * name and Project as the Sidebar shows them.
	 */
	readonly workspaces: readonly {
		readonly name: string;
		readonly project: string | null;
		readonly terminalContextId: string;
	}[];
}

/**
 * Where a content or a Tab of an Area of Tabs can move, read as its menu opens: the Area's Tabs, and
 * the Workspace's other Areas, each named by the Tab it shows, as an Area menu names one, and docked
 * ones named alike told apart by where they sit.
 */
export function readWorkbenchMoveScene(
	runtime: WorkbenchProjectWorkspaceRuntime,
	terminalContextId: string,
): WorkbenchMoveScene | null {
	const workspace = runtime
		.getSnapshot()
		.workspaces.find((each) => workspaceHoldsArea(each, terminalContextId));
	const own = runtime.getTerminalContext(terminalContextId);
	if (workspace === undefined || own === null) return null;
	const named: Omit<WorkbenchMoveArea, 'place'>[] = [];
	for (const [id, floating] of [
		...listWorkspaceDockedContexts(workspace).map((each) => [each, false] as const),
		...(workspace.floatingTerminalContextIds ?? []).map((each) => [each, true] as const),
	]) {
		const tabs = id === terminalContextId ? undefined : runtime.getTerminalContext(id)?.tabModel;
		if (tabs === undefined) continue;
		const { activeTabId, tabs: shown } = tabs.getSnapshot();
		const name = (shown.find((tab) => tab.id === activeTabId) ?? shown[0])?.title ?? '';
		named.push({ floating, name, terminalContextId: id });
	}
	const places = placeDockedAreasAlike(
		readWorkbenchDockedLayout(workspace),
		named.filter((area) => !area.floating),
	);
	const areas = named.map(
		({ floating, name, terminalContextId: id }): WorkbenchMoveArea => ({
			floating,
			name,
			place: places.get(id) ?? null,
			terminalContextId: id,
		}),
	);
	const { projects, workspaces } = runtime.getSnapshot();
	const floating = workspace.floatingTerminalContextIds?.includes(terminalContextId) === true;
	return {
		areas,
		beside: floating ? runtime.getCurrentDockedArea(workspace) : terminalContextId,
		floating,
		tabs: own.tabModel.getSnapshot().tabs.map((tab) => ({ tabId: tab.id, title: tab.title })),
		workspaces: workspaces
			.filter((each) => each.id !== workspace.id)
			.map((each) => ({
				name: each.name,
				project: projects.find((project) => project.id === each.projectId)?.name ?? null,
				terminalContextId: each.terminalContextId,
			})),
	};
}
