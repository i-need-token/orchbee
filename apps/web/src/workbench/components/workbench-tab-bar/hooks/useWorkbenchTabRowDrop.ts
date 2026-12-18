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
import { measureTabRow, type TabRowItemBox } from '../utils/measureTabRow';
import { tabRowDropPlace, type TabRowDropPlace } from '../utils/tabRowDropPlace';
import { tabRowTabDropPlace } from '../utils/tabRowTabDropPlace';

/** What an Area's Tab row needs to take a dragged Panel or Tab. */
export interface WorkbenchTabRowDrops {
	readonly float: WorkbenchFloatDrop;
	/** Shows a Tab a dragged Panel rests over, so it can drop into that Tab's Panels. */
	readonly hover: WorkbenchDragHover;
}

/**
 * The room a horizontal row opens while a drag is over it, where a release puts what the drag
 * carries: before the Tab at `index` in the row's order, or at the end past the last one, as wide as
 * a pinned Tab where it lands among the pinned ones.
 */
export interface WorkbenchTabRowDropView {
	readonly index: number;
	readonly pinned: boolean;
}

function viewKey(view: WorkbenchTabRowDropView | null): string {
	return view === null ? '' : `${view.index}:${view.pinned}`;
}

/**
 * Lets a dragged whole Panel drop on `element`, the Tab row of the Area
 * `terminalContextId`, as a new Tab where the pointer is: between two Tabs, or at the end past the
 * last one. A vertical row takes it at the end. A place between pinned Tabs, or where the Tab the move
 * closes already stands, refuses it with the no-drop pointer. A Tab, or a Tab Group, dragged from
 * another Area's row joins this one where the pointer is, never inside a group, and a pinned one among
 * the pinned Tabs; back in its own row, it moves there the same way. A whole docked Area of Tabs
 * dragged here merges into this Area, its Tabs joining the row's end; its own row and the File Bar's
 * drag refuse it. With Alt held a release moves a Panel, a Tab or a Tab Group into the floating window
 * instead, which lights that window's drop place. Returns the room the row opens where a release
 * lands, which the row's Tabs, as they stood when the drag came over it, place.
 */
export function useWorkbenchTabRowDrop(
	element: HTMLElement | null,
	drops: WorkbenchTabRowDrops | undefined,
	terminalContextId: string | undefined,
	tabModel: TabModel,
	vertical: boolean,
): WorkbenchTabRowDropView | null {
	const [view, setView] = React.useState<WorkbenchTabRowDropView | null>(null);
	const float = drops?.float;
	const hover = drops?.hover;
	React.useEffect(() => {
		if (
			element === null ||
			float === undefined ||
			hover === undefined ||
			terminalContextId === undefined
		) {
			return undefined;
		}
		/** A drag shows the Tab it rests over, so it can drop into that Tab's Panels. */
		const rest = (point: PointerDragPoint | null) => {
			const tab = point?.element.closest<HTMLElement>('[role="tab"][data-tab-id]') ?? null;
			const tabId = tab !== null && element.contains(tab) ? tab.dataset['tabId'] : undefined;
			hover.rest(tabId === undefined ? null : { kind: 'tab', tabId, terminalContextId });
		};
		let shown = '';
		const show = (next: WorkbenchTabRowDropView | null) => {
			const key = viewKey(next);
			if (key === shown) return;
			shown = key;
			setView(next);
		};
		// Where the row's Tabs stood as the drag came over it, before it opened room for the drag.
		let measured: readonly TabRowItemBox[] | null = null;
		const boxes = () => {
			measured ??= measureTabRow(element);
			return measured;
		};
		/** Opens room at `index`, or at the end, for a horizontal row. */
		const showRoom = (index: number | undefined, pinned: boolean) => {
			show(vertical ? null : { index: index ?? tabModel.getSnapshot().tabs.length, pinned });
		};
		const placeOf = (payload: WorkbenchPanelDragPayload, clientX: number): TabRowDropPlace => {
			const snapshot = tabModel.getSnapshot();
			const closing =
				payload.aloneInTab && payload.terminalContextId === terminalContextId
					? payload.tabId
					: null;
			if (!vertical) return tabRowDropPlace(boxes(), snapshot, clientX, closing);
			if (closing !== null && snapshot.tabs.at(-1)?.id === closing) return { kind: 'unchanged' };
			return { group: null, index: undefined, kind: 'insert' };
		};
		const tabPlaceOf = (payload: WorkbenchTabDragPayload, clientX: number) =>
			vertical
				? { index: undefined }
				: tabRowTabDropPlace(boxes(), tabModel.getSnapshot(), clientX, payload.pinned);
		/** A Tab drag: any row takes it where the pointer is, its own as a drag that never left it. */
		const overWithTab = (drag: PointerDrag, payload: WorkbenchTabDragPayload, clientX: number) => {
			rest(null);
			if (drag.modifiers.altKey) {
				show(null);
				float.light(!payload.inFloatingWindow);
				return !payload.inFloatingWindow;
			}
			float.light(false);
			const { index } = tabPlaceOf(payload, clientX);
			// Past the last Tab a pinned Tab lands at the end of the pinned ones.
			const pinnedEnd = () => tabModel.getSnapshot().tabs.filter((tab) => tab.pinned).length;
			showRoom(index ?? (payload.pinned ? pinnedEnd() : undefined), payload.pinned);
			return true;
		};
		/** A whole Area's drag: another Area of Tabs merges into this one, at the row's end. */
		const overWithArea = ({ area }: WorkbenchAreaDragPayload) => {
			rest(null);
			float.light(false);
			if (area.kind !== 'tabs' || area.terminalContextId === terminalContextId) {
				show(null);
				return 'forbidden';
			}
			showRoom(undefined, false);
			return true;
		};
		const dropArea = ({ area, merge }: WorkbenchAreaDragPayload) => {
			if (area.kind === 'tabs' && area.terminalContextId !== terminalContextId) {
				merge(terminalContextId);
			}
		};
		const dropTab = (drag: PointerDrag, payload: WorkbenchTabDragPayload, clientX: number) => {
			if (drag.modifiers.altKey) {
				if (!payload.inFloatingWindow) payload.move({ kind: 'float' });
				return;
			}
			const { index } = tabPlaceOf(payload, clientX);
			if (payload.terminalContextId === terminalContextId) {
				// Past the last Tab is the end of its segment: the pinned Tabs', or the row's.
				const { tabs } = tabModel.getSnapshot();
				const pinnedCount = tabs.filter((tab) => tab.pinned).length;
				payload.returnTo(index ?? (payload.pinned ? pinnedCount : tabs.length));
				return;
			}
			payload.move({ kind: 'area', terminalContextId, ...(index === undefined ? {} : { index }) });
		};
		/** Lands what `drag` carries at `clientX`, by the Tabs as they stood before the row made room. */
		const land = (drag: PointerDrag, clientX: number) => {
			const tab = WORKBENCH_TAB_DRAG.read(drag);
			if (tab !== undefined) {
				dropTab(drag, tab, clientX);
				return;
			}
			const area = WORKBENCH_AREA_DRAG.read(drag);
			if (area !== undefined) {
				dropArea(area);
				return;
			}
			const payload = WORKBENCH_PANEL_DRAG.read(drag);
			if (payload === undefined) return;
			if (drag.modifiers.altKey) {
				if (!payload.inFloatingWindow) payload.move({ kind: 'float' });
				return;
			}
			const place = placeOf(payload, clientX);
			if (place.kind !== 'insert') return;
			payload.move({
				kind: 'new-tab',
				terminalContextId,
				...(place.index === undefined ? {} : { index: place.index }),
			});
		};
		return registerPointerDropTarget(element, {
			drop: (drag, point) => {
				show(null);
				float.light(false);
				rest(null);
				land(drag, point.clientX);
				measured = null;
			},
			leave: () => {
				show(null);
				float.light(false);
				rest(null);
				measured = null;
			},
			over: (drag, point) => {
				const tab = WORKBENCH_TAB_DRAG.read(drag);
				if (tab !== undefined) return overWithTab(drag, tab, point.clientX);
				const area = WORKBENCH_AREA_DRAG.read(drag);
				if (area !== undefined) return overWithArea(area);
				const payload = WORKBENCH_PANEL_DRAG.read(drag);
				if (payload === undefined) return false;
				rest(point);
				if (drag.modifiers.altKey) {
					show(null);
					float.light(!payload.inFloatingWindow);
					return !payload.inFloatingWindow;
				}
				float.light(false);
				const place = placeOf(payload, point.clientX);
				if (place.kind !== 'insert') {
					show(null);
					return 'forbidden';
				}
				showRoom(place.index, false);
				return true;
			},
			takes: (drag) =>
				WORKBENCH_PANEL_DRAG.read(drag) !== undefined ||
				WORKBENCH_TAB_DRAG.read(drag) !== undefined ||
				WORKBENCH_AREA_DRAG.read(drag) !== undefined,
		});
	}, [element, float, hover, tabModel, terminalContextId, vertical]);
	return view;
}
