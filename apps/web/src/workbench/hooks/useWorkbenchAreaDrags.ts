import { useMemoizedFn } from '@orchbee/foundation/react';
import type { TabStripDragDetach } from '@orchbee/tab-strip';
import * as React from 'react';

import { carryPointerDrag, PointerDragCarrier } from '../../pointer-drag';
import { workspaceHoldsArea } from '../../project-workspace';
import { WORKBENCH_ACTION_IDS } from '../actions/workbench-action-ids';
import { WORKBENCH_TAB_DRAG, type WorkbenchTabDragPayload } from '../model/workbench-area-drag';
import type { WorkbenchDragHover } from '../model/WorkbenchDragHover';
import type { WorkbenchFloatDrop } from '../model/WorkbenchFloatDrop';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchAuthority } from '../types/workbench-authority';
import type { useWorkbenchActions } from './useWorkbenchActions';

/** Drags of whole Tabs and Areas in this window, and the places on their way. */
export interface WorkbenchAreaDrags {
	/**
	 * Carries on the drag of a Tab, or of a Tab Group by its name, that left the Tab row of
	 * `terminalContextId`, and answers whether it does: a drag of several selected Tabs stays in its row.
	 */
	readonly carryTab: (terminalContextId: string, detach: TabStripDragDetach) => boolean;
	readonly float: WorkbenchFloatDrop;
	readonly hover: WorkbenchDragHover;
}

interface UseWorkbenchAreaDragsOptions {
	readonly authority: WorkbenchAuthority;
	readonly float: WorkbenchFloatDrop;
	readonly hover: WorkbenchDragHover;
	readonly invoke: ReturnType<typeof useWorkbenchActions>['invoke'];
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
}

/**
 * A window's drags of whole Tabs and Areas, absent without the Area commands. A Tab, or a Tab Group by
 * its name, that leaves its Tab row goes on with its name beside the pointer to the places that take
 * it, and a release there moves it through the Tab's move Action, as its Move to list does.
 */
export function useWorkbenchAreaDrags({
	authority,
	float,
	hover,
	invoke,
	projectWorkspaceRuntime,
}: UseWorkbenchAreaDragsOptions): WorkbenchAreaDrags | undefined {
	const carryTab = useMemoizedFn(
		(terminalContextId: string, { groupId, pointer, tabIds }: TabStripDragDetach): boolean => {
			const context = projectWorkspaceRuntime.getTerminalContext(terminalContextId);
			const workspace = projectWorkspaceRuntime
				.getSnapshot()
				.workspaces.find((each) => workspaceHoldsArea(each, terminalContextId));
			const ownerDocument = pointer.view?.document;
			if (context === null || workspace === undefined || ownerDocument === undefined) return false;
			const { groups, tabs } = context.tabModel.getSnapshot();
			const tab = tabs.find(({ id }) => id === tabIds[0]);
			const group = groupId === null ? undefined : groups.find(({ id }) => id === groupId);
			if (tab === undefined || (groupId === null ? tabIds.length !== 1 : group === undefined)) {
				return false;
			}
			const whole = tabIds.length === tabs.length;
			const floats = workspace.floatingTerminalContextIds?.includes(terminalContextId) === true;
			const payload: WorkbenchTabDragPayload = {
				aloneInArea: whole && !floats,
				aloneInWindow: whole && floats,
				move: (destination) => {
					invoke(
						WORKBENCH_ACTION_IDS.relocateTab,
						groupId === null
							? { destination, tabId: tab.id, terminalContextId }
							: { destination, groupId, terminalContextId },
						'pointer',
					);
				},
				moveToWorkspace: (workspaceId) => {
					const target = projectWorkspaceRuntime
						.getSnapshot()
						.workspaces.find(({ id }) => id === workspaceId);
					if (target === undefined || target.id === workspace.id) return;
					payload.move({ kind: 'area', terminalContextId: target.terminalContextId });
				},
				pinned: groupId === null && tab.pinned,
				terminalContextId,
				workspaceId: workspace.id,
			};
			const label = group === undefined || group.title === '' ? tab.title : group.title;
			// The window keeps the pointer, so a title bar the drag crosses never takes it.
			const root = ownerDocument.documentElement;
			const { pointerId } = pointer;
			try {
				root.setPointerCapture(pointerId);
			} catch {
				// The pointer is gone; the window still hears its release.
			}
			const endFloat = float.begin();
			const endHover = hover.begin(ownerDocument);
			carryPointerDrag(
				() =>
					new PointerDragCarrier({
						cargo: WORKBENCH_TAB_DRAG.carry(payload, label),
						label: 'always',
						ownerDocument,
						pointer,
					}),
				pointerId,
				ownerDocument,
				(dropped) => {
					if (root.hasPointerCapture(pointerId)) root.releasePointerCapture(pointerId);
					endFloat();
					endHover(dropped);
				},
			);
			return true;
		},
	);
	const serves = authority.changeAreas !== undefined;
	return React.useMemo(
		() => (serves ? { carryTab, float, hover } : undefined),
		[carryTab, float, hover, serves],
	);
}
