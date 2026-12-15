import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { TabModel } from '@orchbee/tab-strip';
import * as React from 'react';

import {
	registerPointerDropTarget,
	type PointerDrag,
	type PointerDragPoint,
} from '../../../../pointer-drag';
import {
	WORKBENCH_CONTENT_DRAG,
	WORKBENCH_PANEL_DRAG,
	type WorkbenchContentDragPayload,
	type WorkbenchPanelDragPayload,
} from '../../../model/workbench-content-drag';
import type { WorkbenchDragHover } from '../../../model/WorkbenchDragHover';
import type { WorkbenchFloatDrop } from '../../../model/WorkbenchFloatDrop';
import { tabRowDropPlace, type TabRowDropPlace } from '../utils/tabRowDropPlace';

/** What an Area's Tab row needs to take a dragged content or Panel as a new Tab. */
export interface WorkbenchTabRowDrops {
	readonly float: WorkbenchFloatDrop;
	/** Shows a Tab a dragged content rests over, so it can drop into that Tab's Panels. */
	readonly hover: WorkbenchDragHover;
}

/** What the row shows while a drag is over it. */
export type WorkbenchTabRowDropView =
	/**
	 * A release lands a new Tab: the line that says what it does, at the row's start or end, away from
	 * the insertion `inlineStart` pixels from the row's start, which a vertical row does not show.
	 */
	| {
			readonly hint: string;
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
 * closes already stands, refuses it with the no-drop pointer. With Alt held a release floats what
 * the drag carries instead, which lights the place to float it. Returns what the row shows.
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
		/** A content's drag shows the Tab it rests over; a Panel's stays with its own Tab. */
		const rest = (drag: PointerDrag, point: PointerDragPoint | null) => {
			const tab =
				point === null || WORKBENCH_CONTENT_DRAG.read(drag) === undefined
					? null
					: point.element.closest<HTMLElement>('[role="tab"][data-tab-id]');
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
				rest(drag, null);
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
			leave: (drag) => {
				show(null);
				float.light(false);
				rest(drag, null);
			},
			over: (drag, point) => {
				const payload = dragPayload(drag);
				if (payload === undefined) return false;
				rest(drag, point);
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
			takes: (drag) => dragPayload(drag) !== undefined,
		});
	}, [element, float, hover, intl, tabModel, terminalContextId, vertical]);
	return view;
}
