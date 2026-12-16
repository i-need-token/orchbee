import * as React from 'react';

import { registerPointerDropTarget, type PointerDragPoint } from '../../../../pointer-drag';
import { WORKBENCH_TAB_DRAG } from '../../../model/workbench-area-drag';
import {
	WORKBENCH_CONTENT_DRAG,
	WORKBENCH_PANEL_DRAG,
} from '../../../model/workbench-content-drag';
import type { WorkbenchDragHover } from '../../../model/WorkbenchDragHover';

/** The Workspace in the Sidebar under the drag, if any. */
function workspaceAt(point: PointerDragPoint | null): string | null {
	return point?.element.closest('[data-workspace-id]')?.getAttribute('data-workspace-id') ?? null;
}

/**
 * Lets a dragged content, whole Panel or whole Tab rest over a Workspace in the Sidebar, which `hover`
 * shows after 0.6 s so the drag can drop into it. A Tab, or a Tab Group, dropped on another Workspace
 * moves to the end of its first Area of Tabs; the Sidebar takes no other drop.
 */
export function useSidebarDragRest(
	rootReference: React.RefObject<HTMLElement | null>,
	hover: WorkbenchDragHover | undefined,
): void {
	React.useEffect(() => {
		const root = rootReference.current;
		if (root === null || hover === undefined) return undefined;
		const rest = (point: PointerDragPoint | null) => {
			const workspaceId = workspaceAt(point);
			hover.rest(workspaceId === null ? null : { kind: 'workspace', workspaceId });
		};
		return registerPointerDropTarget(root, {
			drop: (drag, point) => {
				rest(null);
				const workspaceId = workspaceAt(point);
				if (workspaceId !== null) WORKBENCH_TAB_DRAG.read(drag)?.moveToWorkspace(workspaceId);
			},
			leave: () => {
				rest(null);
			},
			over: (drag, point) => {
				rest(point);
				const tab = WORKBENCH_TAB_DRAG.read(drag);
				const workspaceId = workspaceAt(point);
				return tab !== undefined && workspaceId !== null && workspaceId !== tab.workspaceId;
			},
			takes: (drag) =>
				WORKBENCH_CONTENT_DRAG.read(drag) !== undefined ||
				WORKBENCH_PANEL_DRAG.read(drag) !== undefined ||
				WORKBENCH_TAB_DRAG.read(drag) !== undefined,
		});
	}, [hover, rootReference]);
}
