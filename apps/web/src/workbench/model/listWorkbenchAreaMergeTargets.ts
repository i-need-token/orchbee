import { listWorkspaceDockedContexts, workspaceHoldsArea } from '../../project-workspace';
import type { WorkbenchAreaSide } from './workbench-area-drag';
import { listWorkbenchNeighborAreas, nameWorkbenchArea } from './workbench-neighbor-areas';
import type { WorkbenchProjectWorkspaceRuntime } from './WorkbenchProjectWorkspaceRuntime';

/** A docked Area of Tabs another Area of Tabs merges into. */
export interface WorkbenchAreaMergeTarget {
	/** The side of that Area it stands on, or the layout for the floating window's. */
	readonly side: WorkbenchAreaSide | 'layout';
	readonly terminalContextId: string;
	/** The title of the Tab it shows. */
	readonly title: string;
}

/**
 * The docked Areas of Tabs an Area of Tabs merges into, as its menu and Search list them: the ones
 * beside a docked Area, and for the floating window the one this window's keys last acted on. None
 * for a Workspace's only docked Area, nor for the floating window while that one holds no Tab, which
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
	const reached = listWorkspaceDockedContexts(workspace).includes(terminalContextId)
		? listWorkbenchNeighborAreas(runtime, workspace, terminalContextId)
		: [
				{
					...nameWorkbenchArea(runtime, runtime.getCurrentDockedArea(workspace)),
					side: 'layout' as const,
				},
			];
	return reached.flatMap(({ title, ...target }) => (title === null ? [] : [{ ...target, title }]));
}
