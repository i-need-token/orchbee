import { listWorkspaceDockedContexts, workspaceHoldsArea } from '../../project-workspace';
import {
	neighborDockedAreas,
	placeDockedAreasAlike,
	readWorkbenchDockedLayout,
	type WorkbenchAreaPlace,
} from './workbench-docked-layout';
import type { WorkbenchProjectWorkspaceRuntime } from './WorkbenchProjectWorkspaceRuntime';

/** A docked Area of Tabs another Area of Tabs merges into, named by the Tab it shows. */
export interface WorkbenchAreaMergeTarget {
	readonly name: string;
	/** Where it sits in the layout, while another target has its name; null otherwise. */
	readonly place: WorkbenchAreaPlace | null;
	readonly terminalContextId: string;
}

/**
 * The docked Areas of Tabs an Area of Tabs merges into, as its menu and Search list them: from a
 * docked Area among several, each that shares an edge with it, and from the floating window, each of
 * the layout's; of those, each that shows a Tab, by that Tab's title. None for a Workspace's only
 * docked Area, nor for the floating window while the Workspace's one docked Area holds no Tab, which
 * Put back in layout fills instead.
 */
export function listWorkbenchAreaMergeTargets(
	runtime: WorkbenchProjectWorkspaceRuntime,
	terminalContextId: string,
): readonly WorkbenchAreaMergeTarget[] {
	const workspace = runtime
		.getSnapshot()
		.workspaces.find((each) => workspaceHoldsArea(each, terminalContextId));
	if (workspace === undefined) return [];
	const docked = listWorkspaceDockedContexts(workspace);
	let reached: readonly string[] = docked;
	if (docked.includes(terminalContextId)) {
		reached =
			docked.length < 2 || workspace.layout === undefined
				? []
				: neighborDockedAreas(workspace.layout, terminalContextId);
	}
	const named = reached.flatMap((target) => {
		const tabs = runtime.getTerminalContext(target)?.tabModel.getSnapshot();
		const tab = tabs?.tabs.find(({ id }) => id === tabs.activeTabId) ?? tabs?.tabs[0];
		return tab === undefined ? [] : [{ name: tab.title, terminalContextId: target }];
	});
	const places = placeDockedAreasAlike(readWorkbenchDockedLayout(workspace), named);
	return named.map((target) => ({
		...target,
		place: places.get(target.terminalContextId) ?? null,
	}));
}
