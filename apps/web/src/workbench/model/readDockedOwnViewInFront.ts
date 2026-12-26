import type { WorkbenchFloatingWindows } from './WorkbenchFloatingWindows';
import type { WorkbenchProjectWorkspaceRuntime } from './WorkbenchProjectWorkspaceRuntime';

/** A view this window alone holds, by its Tab and its Workspace. */
interface DockedOwnViewInFront {
	readonly tabId: string;
	readonly workspaceId: string;
}

/**
 * The view this window alone holds that shows in the row of the docked Area the keys act on, such as
 * a new file made from that row's menu; null where a Tab of that Area shows, and while the keys are in
 * the Workspace's large floating window.
 */
export function readDockedOwnViewInFront(
	runtime: Pick<WorkbenchProjectWorkspaceRuntime, 'getFocusedArea' | 'getSnapshot'>,
	windows: Pick<WorkbenchFloatingWindows, 'docked' | 'keysBeside' | 'of'>,
): DockedOwnViewInFront | null {
	const { activeLocation } = runtime.getSnapshot();
	if (activeLocation.kind !== 'workspace') return null;
	const { workspaceId } = activeLocation;
	if (windows.of(workspaceId).mode.kind === 'open' && !windows.keysBeside(workspaceId)) return null;
	const areaId = runtime.getFocusedArea();
	const tabId = areaId === null ? null : windows.docked.shownIn(areaId);
	return tabId === null ? null : { tabId, workspaceId };
}
