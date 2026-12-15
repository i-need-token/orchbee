import * as React from 'react';

import { registerPointerDropTarget, type PointerDragPoint } from '../../../../pointer-drag';
import { WORKBENCH_CONTENT_DRAG } from '../../../model/workbench-content-drag';
import type { WorkbenchDragHover } from '../../../model/WorkbenchDragHover';

/**
 * Lets a dragged content rest over a Workspace in the Sidebar, which `hover` shows after 0.6 s so the
 * drag can drop into it. The Sidebar takes no drop itself.
 */
export function useSidebarContentDragRest(
	rootReference: React.RefObject<HTMLElement | null>,
	hover: WorkbenchDragHover | undefined,
): void {
	React.useEffect(() => {
		const root = rootReference.current;
		if (root === null || hover === undefined) return undefined;
		const rest = (point: PointerDragPoint | null) => {
			const workspaceId =
				point?.element.closest('[data-workspace-id]')?.getAttribute('data-workspace-id') ?? null;
			hover.rest(workspaceId === null ? null : { kind: 'workspace', workspaceId });
		};
		return registerPointerDropTarget(root, {
			drop: () => {
				rest(null);
			},
			leave: () => {
				rest(null);
			},
			over: (_drag, point) => {
				rest(point);
				return false;
			},
			takes: (drag) => WORKBENCH_CONTENT_DRAG.read(drag) !== undefined,
		});
	}, [hover, rootReference]);
}
