import type { TabModel } from '@orchbee/tab-strip';
import * as React from 'react';

import {
	registerPointerDropTarget,
	type PointerDrag,
	type PointerDragPoint,
} from '../../../../pointer-drag';
import {
	WORKBENCH_AREA_DRAG,
	WORKBENCH_TAB_DRAG,
	type WorkbenchAreaDragPayload,
	type WorkbenchTabDragPayload,
} from '../../../model/workbench-area-drag';
import {
	WORKBENCH_PANEL_DRAG,
	type WorkbenchPanelDragPayload,
} from '../../../model/workbench-content-drag';
import type { WorkbenchDragHover } from '../../../model/WorkbenchDragHover';
import type { WorkbenchFloatDrop } from '../../../model/WorkbenchFloatDrop';
import type { WorkbenchTabRowDrag } from '../../../model/WorkbenchTabRowDrag';
import { areaBoundaryAt } from '../../../model/workbench-floating-row';
import type { WorkbenchDragGhost } from '../../../types/workbench-drag-ghost';
import { measureTabRow, type TabRowItemBox } from '../utils/measureTabRow';
import { tabRowDropPlace, type TabRowDropPlace } from '../utils/tabRowDropPlace';
import { tabRowTabDropPlace } from '../utils/tabRowTabDropPlace';

/** What an Area's Tab row needs to take a dragged Panel or Tab. */
export interface WorkbenchTabRowDrops {
	readonly float: WorkbenchFloatDrop;
	/** Shows a Tab a dragged Panel rests over, so it can drop into that Tab's Panels. */
	readonly hover: WorkbenchDragHover;
	/** Shows the Tab a release would put in the row, and fades the ones the drag takes along. */
	readonly rowDrag: WorkbenchTabRowDrag;
}

/**
 * Lets a dragged whole Panel drop on `element`, the Tab row of the Area
 * `terminalContextId`, as a new Tab where the pointer is: between two Tabs, after the pinned ones, or
 * at the end past the last one. A vertical row takes it at the end. A place where the Tab the move
 * closes already stands refuses it with the no-drop pointer. A Tab, or a Tab Group, dragged from
 * another Area's row joins this one where the pointer is, never inside a group, and a pinned one among
 * the pinned Tabs; back in its own row, it moves there the same way. A whole docked Area of Tabs
 * dragged here merges into this Area, its Tabs joining the row's end; its own row and the File Bar's
 * drag refuse it. With Alt held a release moves a Panel, a Tab or a Tab Group into the floating window
 * instead, which lights that window's drop place. A horizontal row shows the Tab a release would put
 * there, at the place among the Tabs as they stood when the drag came over the row, so the pointer's
 * label leaves it to the row. `ownIds` are the row's Tabs that its Area does not hold, the views this
 * window alone has: what joins the Area takes its place among the Area's own Tabs.
 */
export function useWorkbenchTabRowDrop(
	element: HTMLElement | null,
	drops: WorkbenchTabRowDrops | undefined,
	terminalContextId: string | undefined,
	tabModel: TabModel,
	vertical: boolean,
	ownIds: ReadonlySet<string>,
): void {
	React.useEffect(() => {
		if (element === null || drops === undefined || terminalContextId === undefined) {
			return undefined;
		}
		const { float, hover, rowDrag } = drops;
		/** A drag shows the Tab it rests over, so it can drop into that Tab's Panels. */
		const rest = (point: PointerDragPoint | null) => {
			const tab = point?.element.closest<HTMLElement>('[role="tab"][data-tab-id]') ?? null;
			const tabId = tab !== null && element.contains(tab) ? tab.dataset['tabId'] : undefined;
			hover.rest(
				tabId === undefined || ownIds.has(tabId) ? null : { kind: 'tab', tabId, terminalContextId },
			);
		};
		// Where the row's Tabs stood as the drag came over it, before it opened room for the drag.
		let measured: readonly TabRowItemBox[] | null = null;
		const boxes = () => {
			measured ??= measureTabRow(element);
			return measured;
		};
		/** The place among the Area's own Tabs of one in the row. */
		const placeInArea = (index: number) =>
			areaBoundaryAt(tabModel.getSnapshot().tabs, ownIds, index);
		/**
		 * Shows `ghost` in a horizontal row at `index`, or at the end, as the answer to its drag: a Tab
		 * `back` over its own row exactly there, another where it joins the Area's Tabs.
		 */
		const showTab = (
			ghost: WorkbenchDragGhost | null,
			index: number | undefined,
			pinned: boolean,
			back = false,
		): true | 'shown' => {
			if (vertical || ghost === null) {
				rowDrag.land(null);
				return true;
			}
			const rowIndex = index ?? tabModel.getSnapshot().tabs.length;
			rowDrag.land({
				ghost,
				index: placeInArea(rowIndex),
				overContent: false,
				pinned,
				rowIndex: back ? rowIndex : undefined,
				terminalContextId,
			});
			return 'shown';
		};
		const placeOf = (
			payload: WorkbenchPanelDragPayload,
			clientX: number,
		): TabRowDropPlace | null => {
			const snapshot = tabModel.getSnapshot();
			const closing =
				payload.aloneInTab && payload.terminalContextId === terminalContextId
					? payload.tabId
					: null;
			if (!vertical) return tabRowDropPlace(boxes(), snapshot, clientX, closing);
			return closing !== null && snapshot.tabs.at(-1)?.id === closing ? null : { index: undefined };
		};
		const tabPlaceOf = (payload: WorkbenchTabDragPayload, clientX: number) =>
			vertical
				? { index: undefined }
				: tabRowTabDropPlace(boxes(), tabModel.getSnapshot(), clientX, payload.pinned);
		/** A Tab drag: any row takes it where the pointer is, its own as a drag that never left it. */
		const overWithTab = (drag: PointerDrag, payload: WorkbenchTabDragPayload, clientX: number) => {
			rest(null);
			if (drag.modifiers.altKey) {
				rowDrag.land(null);
				float.light(!payload.inFloatingWindow);
				return !payload.inFloatingWindow;
			}
			float.light(false);
			const { index } = tabPlaceOf(payload, clientX);
			// Past the last Tab a pinned Tab lands at the end of the pinned ones.
			const pinnedEnd = () => tabModel.getSnapshot().tabs.filter((tab) => tab.pinned).length;
			return showTab(
				payload.ghost,
				index ?? (payload.pinned ? pinnedEnd() : undefined),
				payload.pinned,
				payload.terminalContextId === terminalContextId,
			);
		};
		/** A whole Area's drag: another Area of Tabs merges into this one, at the row's end. */
		const overWithArea = ({ area, ghost }: WorkbenchAreaDragPayload) => {
			rest(null);
			float.light(false);
			if (area.kind !== 'tabs' || area.terminalContextId === terminalContextId) {
				rowDrag.land(null);
				return 'forbidden';
			}
			return showTab(ghost, undefined, false);
		};
		const dropArea = ({ area, merge }: WorkbenchAreaDragPayload) =>
			area.kind === 'tabs' && area.terminalContextId !== terminalContextId
				? merge(terminalContextId)
				: undefined;
		const dropTab = (drag: PointerDrag, payload: WorkbenchTabDragPayload, clientX: number) => {
			if (drag.modifiers.altKey) {
				return payload.inFloatingWindow ? undefined : payload.move({ kind: 'float' });
			}
			const { index } = tabPlaceOf(payload, clientX);
			if (payload.terminalContextId === terminalContextId) {
				// Past the last Tab is the end of its segment: the pinned Tabs', or the row's.
				const { tabs } = tabModel.getSnapshot();
				const pinnedCount = tabs.filter((tab) => tab.pinned).length;
				payload.returnTo(index ?? (payload.pinned ? pinnedCount : tabs.length));
				return undefined;
			}
			return payload.move({
				kind: 'area',
				terminalContextId,
				...(index === undefined ? {} : { index: placeInArea(index) }),
			});
		};
		/** Lands what `drag` carries at `clientX`, by the Tabs as they stood before the row made room. */
		const land = (drag: PointerDrag, clientX: number): Promise<unknown> | undefined => {
			const tab = WORKBENCH_TAB_DRAG.read(drag);
			if (tab !== undefined) return dropTab(drag, tab, clientX);
			const area = WORKBENCH_AREA_DRAG.read(drag);
			if (area !== undefined) return dropArea(area);
			const payload = WORKBENCH_PANEL_DRAG.read(drag);
			if (payload === undefined) return undefined;
			if (drag.modifiers.altKey) {
				return payload.inFloatingWindow ? undefined : payload.move({ kind: 'float' });
			}
			const place = placeOf(payload, clientX);
			if (place === null) return undefined;
			return payload.move({
				kind: 'new-tab',
				terminalContextId,
				...(place.index === undefined ? {} : { index: placeInArea(place.index) }),
			});
		};
		const leave = () => {
			rowDrag.land(null);
			float.light(false);
			rest(null);
			measured = null;
		};
		return registerPointerDropTarget(element, {
			drop: (drag, point) => {
				const move = land(drag, point.clientX);
				if (move === undefined) leave();
				// A rest shows nothing more once the drag is over.
				else rest(null);
				return move;
			},
			leave,
			over: (drag, point) => {
				const tab = WORKBENCH_TAB_DRAG.read(drag);
				if (tab !== undefined) return overWithTab(drag, tab, point.clientX);
				const area = WORKBENCH_AREA_DRAG.read(drag);
				if (area !== undefined) return overWithArea(area);
				const payload = WORKBENCH_PANEL_DRAG.read(drag);
				if (payload === undefined) return false;
				rest(point);
				if (drag.modifiers.altKey) {
					rowDrag.land(null);
					float.light(!payload.inFloatingWindow);
					return !payload.inFloatingWindow;
				}
				float.light(false);
				const place = placeOf(payload, point.clientX);
				if (place === null) {
					rowDrag.land(null);
					return 'forbidden';
				}
				return showTab(payload.ghost, place.index, false);
			},
			takes: (drag) =>
				WORKBENCH_PANEL_DRAG.read(drag) !== undefined ||
				WORKBENCH_TAB_DRAG.read(drag) !== undefined ||
				WORKBENCH_AREA_DRAG.read(drag) !== undefined,
		});
	}, [drops, element, ownIds, tabModel, terminalContextId, vertical]);
}
