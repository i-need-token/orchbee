import { orderFloatingRow } from './workbench-floating-row';
import type { WorkbenchFloatingWindows } from './WorkbenchFloatingWindows';
import type { WorkbenchProjectWorkspaceRuntime } from './WorkbenchProjectWorkspaceRuntime';

/**
 * The ids of the Tabs in the row of a Workspace's floating window, in its order: those of its Area and
 * the views this Client alone holds among them.
 */
export function readFloatingRow(
	runtime: Pick<WorkbenchProjectWorkspaceRuntime, 'getTerminalContext'>,
	windows: Pick<WorkbenchFloatingWindows, 'of'>,
	workspaceId: string,
): readonly string[] {
	const { areaId, ownViews, rowOrder } = windows.of(workspaceId);
	const area = areaId === null ? null : runtime.getTerminalContext(areaId);
	return orderFloatingRow(area?.tabModel.getSnapshot().tabs ?? [], ownViews.tabs, rowOrder);
}
