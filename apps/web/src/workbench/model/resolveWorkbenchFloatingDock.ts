import { listWorkspaceDockedContexts, type WorkbenchWorkspace } from '../../project-workspace';
import type { WorkbenchAreaDestination } from '../types/workbench-authority';
import { readWorkbenchDockedLayout, rightDockedAreas } from './workbench-docked-layout';
import { nameWorkbenchArea } from './workbench-neighbor-areas';
import type { WorkbenchProjectWorkspaceRuntime } from './WorkbenchProjectWorkspaceRuntime';

/** Where the floating window's Tabs go in the layout, all together. */
type WorkbenchFloatingDock =
	/** Into a docked Area of Tabs: the one on the layout's right, or the only one there is to join. */
	| {
			readonly kind: 'join';
			readonly place: 'layout' | 'right';
			readonly terminalContextId: string;
	  }
	/** Into a new one on the layout's right. */
	| {
			readonly destination: WorkbenchAreaDestination;
			readonly kind: 'new-area';
			readonly place: 'right';
	  };

/**
 * Where a Workspace's floating window docks: on the right, where its Tabs show beside what the person
 * works in. Of several Areas of Tabs there, the one this window's keys last acted on takes them, else
 * the first; beside a layout's only Area they get half its room. A layout without a Tab, or one this
 * window shows a single Area of, takes them as it is.
 */
export function resolveWorkbenchFloatingDock(
	runtime: WorkbenchProjectWorkspaceRuntime,
	workspace: WorkbenchWorkspace,
	showsOneArea: boolean,
): WorkbenchFloatingDock {
	const first = workspace.terminalContextId;
	const alone = listWorkspaceDockedContexts(workspace).length === 1;
	if (showsOneArea || (alone && nameWorkbenchArea(runtime, first).title === null)) {
		return { kind: 'join', place: 'layout', terminalContextId: first };
	}
	const right = rightDockedAreas(readWorkbenchDockedLayout(workspace));
	const current = runtime.getCurrentDockedArea(workspace);
	const joined = right.includes(current) ? current : right[0];
	if (joined !== undefined) return { kind: 'join', place: 'right', terminalContextId: joined };
	return {
		destination: alone
			? { direction: 'right', kind: 'edge', target: { kind: 'tabs', terminalContextId: first } }
			: { kind: 'layout' },
		kind: 'new-area',
		place: 'right',
	};
}
