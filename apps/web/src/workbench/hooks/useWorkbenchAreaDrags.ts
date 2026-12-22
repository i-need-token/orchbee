import type { ActionResult } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileBarMessages, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { TabStripDragDetach } from '@orchbee/tab-strip';
import * as React from 'react';

import { carryPointerDrag, PointerDragCarrier, startPointerDrag } from '../../pointer-drag';
import {
	findWorkbenchWorkspace,
	listWorkspaceDockedContexts,
	workspaceHoldsArea,
} from '../../project-workspace';
import { WORKBENCH_ACTION_IDS } from '../actions/workbench-action-ids';
import {
	WORKBENCH_AREA_DRAG,
	WORKBENCH_TAB_DRAG,
	type WorkbenchAreaDragPayload,
	type WorkbenchTabDragPayload,
} from '../model/workbench-area-drag';
import {
	fileBarEdge,
	fileBarLayoutEdge,
	movesDockedArea,
	readWorkbenchDockedLayout,
} from '../model/workbench-docked-layout';
import type { WorkbenchDragHover } from '../model/WorkbenchDragHover';
import type { WorkbenchFloatDrop } from '../model/WorkbenchFloatDrop';
import type { WorkbenchHiddenDockedAreas } from '../model/WorkbenchHiddenDockedAreas';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchTabRowDrag } from '../model/WorkbenchTabRowDrag';
import type {
	WorkbenchAreaDestination,
	WorkbenchAreaReference,
	WorkbenchAuthority,
} from '../types/workbench-authority';
import type { useWorkbenchActions } from './useWorkbenchActions';

/** What the place a whole Area's drag starts from hears of it, to step out of the drag's way. */
interface WorkbenchAreaDragWatch {
	/** The drag started. */
	readonly started: () => void;
	/**
	 * The drag is over: `move` is the move its drop sent, which settles as the Session answers it, or
	 * null where it was cancelled or released where nothing takes it.
	 */
	readonly ended: (move: Promise<ActionResult<unknown>> | null) => void;
}

/** Drags of whole Tabs and Areas in this window, and the places on their way. */
export interface WorkbenchAreaDrags {
	/**
	 * Carries on the drag of a Tab, or of a Tab Group by its name, that left the Tab row of
	 * `terminalContextId`, and answers whether it does: a drag of several selected Tabs stays in its
	 * row. `icon` is the Tab's, or the group's first one's.
	 */
	readonly carryTab: (
		terminalContextId: string,
		detach: TabStripDragDetach,
		icon: React.ReactNode,
	) => boolean;
	readonly float: WorkbenchFloatDrop;
	readonly hover: WorkbenchDragHover;
	readonly rowDrag: WorkbenchTabRowDrag;
	/**
	 * Follows a press on a docked Area's grip, its Tab row's blank space or the File Bar's toggles row,
	 * which a drag turns into moving the whole Area; `watch` hears the drag start and end. `icon` is
	 * that of the Tab the Area shows, null for the File Bar.
	 */
	readonly pressArea: (
		area: WorkbenchAreaReference,
		event: React.PointerEvent<HTMLElement>,
		icon: React.ReactNode,
		watch?: WorkbenchAreaDragWatch,
	) => void;
}

interface UseWorkbenchAreaDragsOptions {
	readonly authority: WorkbenchAuthority;
	readonly float: WorkbenchFloatDrop;
	/** Gives the shown Area's content the keys that a finished drag left on a Tab or nowhere. */
	readonly giveKeysBack: () => void;
	/** The docked Areas this window keeps out of view, whose edges are none of the layout's. */
	readonly hiddenDockedAreas: WorkbenchHiddenDockedAreas;
	readonly hover: WorkbenchDragHover;
	readonly invoke: ReturnType<typeof useWorkbenchActions>['invoke'];
	readonly rowDrag: WorkbenchTabRowDrag;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
}

/**
 * A window's drags of whole Tabs and Areas, absent without the Area commands. A Tab, or a Tab Group by
 * its name, that leaves its Tab row goes on with its name beside the pointer to the places that take
 * it, and a release there moves it through the Tab's move Action, as its Move to list does. One from
 * the floating window shrinks that window on its way. A docked Area dragged by its grip goes there
 * with its name too, and a release moves or merges it through the Area's Actions, as its Area menu
 * does.
 */
export function useWorkbenchAreaDrags({
	authority,
	float,
	giveKeysBack,
	hiddenDockedAreas,
	hover,
	invoke,
	projectWorkspaceRuntime,
	rowDrag,
}: UseWorkbenchAreaDragsOptions): WorkbenchAreaDrags | undefined {
	const intl = useOrchbeeIntl();
	/** The Workspace an Area of Tabs belongs to; for the File Bar, the one this window shows. */
	const workspaceOf = (area: WorkbenchAreaReference) => {
		const state = projectWorkspaceRuntime.getSnapshot();
		if (area.kind === 'tabs') {
			return state.workspaces.find((each) => workspaceHoldsArea(each, area.terminalContextId));
		}
		const { activeLocation } = state;
		return activeLocation.kind === 'workspace'
			? findWorkbenchWorkspace(state, activeLocation.workspaceId)
			: undefined;
	};
	const pressArea = useMemoizedFn(
		(
			area: WorkbenchAreaReference,
			event: React.PointerEvent<HTMLElement>,
			icon: React.ReactNode,
			watch?: WorkbenchAreaDragWatch,
		): void => {
			let move: Promise<ActionResult<unknown>> | null = null;
			let endCarry: (() => void) | null = null;
			let endFloat: (() => void) | null = null;
			const start = () => {
				const workspace = workspaceOf(area);
				if (workspace === undefined) return null;
				const workspaceId = workspace.id;
				let label = intl.formatMessage(fileBarMessages.label);
				let tabIds: readonly string[] = [];
				if (area.kind === 'tabs') {
					const tabs = projectWorkspaceRuntime.getTerminalContext(area.terminalContextId)?.tabModel;
					const { activeTabId, tabs: shown } = tabs?.getSnapshot() ?? {
						activeTabId: null,
						tabs: [],
					};
					label =
						(shown.find((tab) => tab.id === activeTabId) ?? shown[0])?.title ??
						intl.formatMessage(workbenchMessages.contentMoveLayout);
					tabIds = shown.map((tab) => tab.id);
				}
				const ghost = area.kind === 'tabs' ? { icon, title: label } : null;
				const relocate = (destination: WorkbenchAreaDestination) => {
					move = invoke(
						WORKBENCH_ACTION_IDS.relocateArea,
						{ area, destination, workspaceId },
						'pointer',
					).completion;
					return move;
				};
				const floats = ghost !== null && listWorkspaceDockedContexts(workspace).length > 1;
				const payload: WorkbenchAreaDragPayload = {
					area,
					edgeDrop: (target, side) => {
						const now = findWorkbenchWorkspace(projectWorkspaceRuntime.getSnapshot(), workspaceId);
						if (now === undefined) return null;
						const layout = readWorkbenchDockedLayout(now);
						const edge =
							area.kind === 'file-bar' && target.kind === 'tabs'
								? fileBarLayoutEdge(
										layout,
										target.terminalContextId,
										side,
										hiddenDockedAreas.getSnapshot(),
									)
								: null;
						// Along the layout's edge, as Move File Bar Left or Right, which changes nothing there.
						if (edge !== null) {
							return fileBarEdge(layout) === edge ? null : { kind: 'layout-edge', side: edge };
						}
						return movesDockedArea(layout, area, target, side)
							? { kind: 'beside', side, target }
							: null;
					},
					float: floats ? () => relocate({ kind: 'float' }) : null,
					ghost,
					merge: (targetTerminalContextId) => {
						if (area.kind !== 'tabs') return undefined;
						move = invoke(
							WORKBENCH_ACTION_IDS.mergeArea,
							{ targetTerminalContextId, terminalContextId: area.terminalContextId },
							'pointer',
						).completion;
						return move;
					},
					relocate,
					workspaceId,
				};
				endCarry = rowDrag.carry(tabIds);
				if (floats) endFloat = float.begin(ghost);
				watch?.started();
				return WORKBENCH_AREA_DRAG.carry(payload, label);
			};
			startPointerDrag(event.nativeEvent, event.currentTarget, start, (_dropped, settled) => {
				void settled.then(() => {
					endCarry?.();
					endFloat?.();
					giveKeysBack();
				});
				watch?.ended(move);
			});
		},
	);
	const carryTab = useMemoizedFn(
		(
			terminalContextId: string,
			{ groupId, pointer, returnTo, tabIds }: TabStripDragDetach,
			icon: React.ReactNode,
		): boolean => {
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
			const inFloatingWindow = workspace.floatingTerminalContextId === terminalContextId;
			const label = group === undefined || group.title === '' ? tab.title : group.title;
			const ghost = { icon, title: label };
			const payload: WorkbenchTabDragPayload = {
				aloneInArea: whole && !inFloatingWindow,
				ghost,
				inFloatingWindow,
				move: (destination) =>
					invoke(
						WORKBENCH_ACTION_IDS.relocateTab,
						groupId === null
							? { destination, tabId: tab.id, terminalContextId }
							: { destination, groupId, terminalContextId },
						'pointer',
					).completion,
				moveToWorkspace: (workspaceId) => {
					const target = projectWorkspaceRuntime
						.getSnapshot()
						.workspaces.find(({ id }) => id === workspaceId);
					if (target === undefined || target.id === workspace.id) return undefined;
					return payload.move({ kind: 'area', terminalContextId: target.terminalContextId });
				},
				pinned: groupId === null && tab.pinned,
				returnTo,
				terminalContextId,
				workspaceId: workspace.id,
			};
			// The window keeps the pointer, so a title bar the drag crosses never takes it.
			const root = ownerDocument.documentElement;
			const { pointerId } = pointer;
			try {
				root.setPointerCapture(pointerId);
			} catch {
				// The pointer is gone; the window still hears its release.
			}
			const endCarry = rowDrag.carry(tabIds);
			const endFloat = inFloatingWindow ? null : float.begin(ghost);
			const endHover = hover.begin(ownerDocument);
			hover.leaveFloatingWindow(terminalContextId);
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
				(dropped, settled) => {
					if (root.hasPointerCapture(pointerId)) root.releasePointerCapture(pointerId);
					void settled.then(() => {
						endCarry();
						endFloat?.();
						giveKeysBack();
					});
					endHover(dropped);
				},
			);
			return true;
		},
	);
	const serves = authority.changeAreas !== undefined;
	return React.useMemo(
		() => (serves ? { carryTab, float, hover, pressArea, rowDrag } : undefined),
		[carryTab, float, hover, pressArea, rowDrag, serves],
	);
}
