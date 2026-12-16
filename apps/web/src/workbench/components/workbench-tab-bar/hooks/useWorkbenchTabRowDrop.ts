import { useOrchbeeIntl, workbenchMessages, workbenchTabMessages } from '@orchbee/i18n';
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
	WORKBENCH_CONTENT_DRAG,
	WORKBENCH_PANEL_DRAG,
	type WorkbenchContentDragPayload,
	type WorkbenchPanelDragPayload,
} from '../../../model/workbench-content-drag';
import type { WorkbenchDragHover } from '../../../model/WorkbenchDragHover';
import type { WorkbenchFloatDrop } from '../../../model/WorkbenchFloatDrop';
import { tabRowDropPlace, type TabRowDropPlace } from '../utils/tabRowDropPlace';
import { tabRowTabDropPlace } from '../utils/tabRowTabDropPlace';

/** What an Area's Tab row needs to take a dragged content, Panel or Tab. */
export interface WorkbenchTabRowDrops {
	readonly float: WorkbenchFloatDrop;
	/** Shows a Tab a dragged content rests over, so it can drop into that Tab's Panels. */
	readonly hover: WorkbenchDragHover;
}

/** What the row shows while a drag is over it. */
export type WorkbenchTabRowDropView =
	/**
	 * A release lands a new Tab: the line that says what it does, at the row's start or end, away from
	 * the insertion `inlineStart` pixels from the row's start, which a vertical row does not show. A Tab
	 * back in its own row shows the insertion alone, as a drag that never left it.
	 */
	| {
			readonly hint: string | null;
			readonly hintAtStart: boolean;
			readonly inlineStart: number | null;
			readonly kind: 'insert';
	  }
	/** A release here could never land; the line says why when the reason is not the place itself. */
	| { readonly hint: string | null; readonly kind: 'refused' };

function dragPayload(
	drag: PointerDrag,
): WorkbenchContentDragPayload | WorkbenchPanelDragPayload | undefined {
	return WORKBENCH_CONTENT_DRAG.read(drag) ?? WORKBENCH_PANEL_DRAG.read(drag);
}

function viewKey(view: WorkbenchTabRowDropView | null): string {
	if (view === null) return '';
	return view.kind === 'insert'
		? `insert:${view.hint}:${view.hintAtStart}:${view.inlineStart}`
		: `refused:${view.hint}`;
}

/**
 * Lets a dragged content or whole Panel drop on `element`, the Tab row of the Area
 * `terminalContextId`, as a new Tab where the pointer is: between two Tabs, or at the end past the
 * last one. A vertical row takes it at the end. A place between pinned Tabs, or where the Tab the move
 * closes already stands, refuses it with the no-drop pointer. A Tab, or a Tab Group, dragged from
 * another Area's row joins this one where the pointer is, never inside a group, and a pinned one among
 * the pinned Tabs; back in its own row, it moves there the same way. A whole docked Area of Tabs
 * dragged here merges into this Area, its Tabs joining the row's end; its own row and the File Bar's
 * drag refuse it. With Alt held a release floats what the drag carries instead, which lights the
 * place to float it. Returns what the row shows.
 */
export function useWorkbenchTabRowDrop(
	element: HTMLElement | null,
	drops: WorkbenchTabRowDrops | undefined,
	terminalContextId: string | undefined,
	tabModel: TabModel,
	vertical: boolean,
): WorkbenchTabRowDropView | null {
	const intl = useOrchbeeIntl();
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
		const placeOf = (
			payload: WorkbenchContentDragPayload | WorkbenchPanelDragPayload,
			clientX: number,
		): TabRowDropPlace => {
			const snapshot = tabModel.getSnapshot();
			const closing =
				payload.aloneInTab && payload.terminalContextId === terminalContextId
					? payload.tabId
					: null;
			if (!vertical) return tabRowDropPlace(element, snapshot, clientX, closing);
			if (closing !== null && snapshot.tabs.at(-1)?.id === closing) return { kind: 'unchanged' };
			return { group: null, index: undefined, inlineStart: 0, kind: 'insert' };
		};
		/** The Area named by the Tab it shows, as its menu names it. */
		/** The Area's name, the title of the Tab it shows, as its menu names it. */
		const areaName = () => {
			const { activeTabId, tabs } = tabModel.getSnapshot();
			return (
				(tabs.find((tab) => tab.id === activeTabId) ?? tabs[0])?.title ??
				intl.formatMessage(workbenchMessages.contentMoveLayout)
			);
		};
		const tabPlaceOf = (payload: WorkbenchTabDragPayload, clientX: number) =>
			vertical
				? { index: undefined, inlineStart: 0 }
				: tabRowTabDropPlace(element, tabModel.getSnapshot(), clientX, payload.pinned);
		/** A Tab drag: any row takes it where the pointer is, its own as a drag that never left it. */
		const overWithTab = (drag: PointerDrag, payload: WorkbenchTabDragPayload, clientX: number) => {
			rest(null);
			if (drag.modifiers.altKey) {
				show(null);
				float.light(!payload.aloneInWindow);
				return !payload.aloneInWindow;
			}
			float.light(false);
			const place = tabPlaceOf(payload, clientX);
			show({
				hint:
					payload.terminalContextId === terminalContextId
						? null
						: intl.formatMessage(workbenchTabMessages.tabDropArea, { name: areaName() }),
				hintAtStart: place.inlineStart > element.clientWidth / 2,
				inlineStart: vertical ? null : Math.round(place.inlineStart),
				kind: 'insert',
			});
			return true;
		};
		/** A whole Area's drag: another Area of Tabs merges into this one, at the row's end. */
		const overWithArea = (drag: PointerDrag, payload: WorkbenchAreaDragPayload) => {
			rest(null);
			if (drag.modifiers.altKey) {
				show(null);
				float.light(true);
				return true;
			}
			float.light(false);
			const { area } = payload;
			if (area.kind !== 'tabs' || area.terminalContextId === terminalContextId) {
				show({ hint: null, kind: 'refused' });
				return 'forbidden';
			}
			const end = vertical
				? null
				: tabRowTabDropPlace(element, tabModel.getSnapshot(), Number.POSITIVE_INFINITY, false)
						.inlineStart;
			show({
				hint: intl.formatMessage(workbenchMessages.areaDropMerge, { name: areaName() }),
				hintAtStart: end !== null && end > element.clientWidth / 2,
				inlineStart: end === null ? null : Math.round(end),
				kind: 'insert',
			});
			return true;
		};
		const dropArea = (drag: PointerDrag, payload: WorkbenchAreaDragPayload) => {
			if (drag.modifiers.altKey) {
				payload.relocate({ kind: 'float' });
				return;
			}
			const { area } = payload;
			if (area.kind === 'tabs' && area.terminalContextId !== terminalContextId) {
				payload.merge(terminalContextId);
			}
		};
		const dropTab = (drag: PointerDrag, payload: WorkbenchTabDragPayload, clientX: number) => {
			if (drag.modifiers.altKey) {
				if (!payload.aloneInWindow) payload.move({ kind: 'float' });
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
		const hintOf = (place: Extract<TabRowDropPlace, { kind: 'insert' }>) => {
			if (place.group === null) return intl.formatMessage(workbenchMessages.contentDropNewTab);
			return place.group.title === ''
				? intl.formatMessage(workbenchMessages.contentDropNewTabInUnnamedGroup)
				: intl.formatMessage(workbenchMessages.contentDropNewTabInGroup, {
						group: place.group.title,
					});
		};
		return registerPointerDropTarget(element, {
			drop: (drag, point) => {
				show(null);
				float.light(false);
				rest(null);
				const tab = WORKBENCH_TAB_DRAG.read(drag);
				if (tab !== undefined) {
					dropTab(drag, tab, point.clientX);
					return;
				}
				const area = WORKBENCH_AREA_DRAG.read(drag);
				if (area !== undefined) {
					dropArea(drag, area);
					return;
				}
				const payload = dragPayload(drag);
				if (payload === undefined) return;
				if (drag.modifiers.altKey) {
					if (!payload.aloneInWindow) payload.move({ kind: 'float' });
					return;
				}
				const place = placeOf(payload, point.clientX);
				if (place.kind !== 'insert') return;
				payload.move({
					kind: 'new-tab',
					terminalContextId,
					...(place.index === undefined ? {} : { index: place.index }),
				});
			},
			leave: () => {
				show(null);
				float.light(false);
				rest(null);
			},
			over: (drag, point) => {
				const tab = WORKBENCH_TAB_DRAG.read(drag);
				if (tab !== undefined) return overWithTab(drag, tab, point.clientX);
				const area = WORKBENCH_AREA_DRAG.read(drag);
				if (area !== undefined) return overWithArea(drag, area);
				const payload = dragPayload(drag);
				if (payload === undefined) return false;
				rest(point);
				if (drag.modifiers.altKey) {
					show(null);
					float.light(!payload.aloneInWindow);
					return !payload.aloneInWindow;
				}
				float.light(false);
				const place = placeOf(payload, point.clientX);
				switch (place.kind) {
					case 'pinned':
						show({ hint: intl.formatMessage(workbenchMessages.tabRowDropPinned), kind: 'refused' });
						return 'forbidden';
					case 'unchanged':
						show({ hint: null, kind: 'refused' });
						return 'forbidden';
					case 'insert':
						show({
							hint: hintOf(place),
							hintAtStart: place.inlineStart > element.clientWidth / 2,
							inlineStart: vertical ? null : Math.round(place.inlineStart),
							kind: 'insert',
						});
						return true;
				}
			},
			takes: (drag) =>
				dragPayload(drag) !== undefined ||
				WORKBENCH_TAB_DRAG.read(drag) !== undefined ||
				WORKBENCH_AREA_DRAG.read(drag) !== undefined,
		});
	}, [element, float, hover, intl, tabModel, terminalContextId, vertical]);
	return view;
}
