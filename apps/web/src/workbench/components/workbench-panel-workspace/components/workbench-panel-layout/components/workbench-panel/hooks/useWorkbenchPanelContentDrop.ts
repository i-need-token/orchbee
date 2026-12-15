import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import {
	registerPointerDropTarget,
	type PointerDrag,
	type PointerDragPoint,
} from '../../../../../../../../pointer-drag';
import {
	WORKBENCH_CONTENT_DRAG,
	WORKBENCH_PANEL_DRAG,
	type WorkbenchContentDragPayload,
	type WorkbenchPanelDragPayload,
} from '../../../../../../../model/workbench-content-drag';
import {
	panelContentId,
	type PanelLeaf,
	type PanelSplitDirection,
} from '../../../../../model/panel-workspace-state';
import type { WorkbenchPanelWorkspaceView } from '../../../../../types/panel-workspace-view';
import { getPanelDropDirection } from '../../../../../utils/getPanelDropDirection';

/** Where a dragged content or whole Panel released over a Panel would go, which the Panel shows. */
export type WorkbenchPanelContentDropZone =
	/** It joins the Panel after its last content. */
	| { readonly kind: 'join' }
	/**
	 * It joins the Panel among its tabs at `index`, before the content there or after the last one;
	 * in its own Panel it only moves there.
	 */
	| { readonly index: number; readonly kind: 'tabs'; readonly reorder: boolean }
	/** It becomes a new Panel on that side of this one, or a whole Panel stands there. */
	| { readonly direction: PanelSplitDirection; readonly kind: 'split' };

function sameZone(
	current: WorkbenchPanelContentDropZone | null,
	next: WorkbenchPanelContentDropZone | null,
): boolean {
	if (current === null || next === null) return current === next;
	if (current.kind === 'join' || next.kind === 'join') return current.kind === next.kind;
	if (current.kind === 'split' || next.kind === 'split') {
		return (
			current.kind === 'split' && next.kind === 'split' && current.direction === next.direction
		);
	}
	return current.index === next.index && current.reorder === next.reorder;
}

/**
 * Lets a dragged content or whole Panel drop on `panel`, a Panel of the active Tab, while the
 * authority moves contents. Over its title bar a content joins at the tab boundary nearest the
 * pointer, which in its own Panel only moves it; over a quarter of its body at an edge it becomes a
 * new Panel on that side; elsewhere it joins after the last content. A whole Panel stands on the side
 * of the quarter at an edge it is over; the Panels of its own Tab leave it to that Tab's layout while
 * that layout carries the drag. A release that would change nothing, a split of a content from a
 * Panel it holds alone, a Panel over itself, and any drop in a Tab whose Panel is maximized do not
 * land. With Alt held a release floats what the drag carries instead, which lights the place to float
 * it. Returns where a release would go now.
 */
export function useWorkbenchPanelContentDrop(
	element: HTMLElement | null,
	panel: PanelLeaf,
	view: WorkbenchPanelWorkspaceView,
): WorkbenchPanelContentDropZone | null {
	const [zone, setZone] = React.useState<WorkbenchPanelContentDropZone | null>(null);
	const drags = view.contentDrags;
	const show = (next: WorkbenchPanelContentDropZone | null) => {
		setZone((current) => (sameZone(current, next) ? current : next));
	};
	/** Whether a whole Panel's drag is one its own Tab's layout carries over this Panel of that Tab. */
	const heldHere = (payload: WorkbenchPanelDragPayload): boolean =>
		payload.heldByItsTab() &&
		payload.terminalContextId === drags?.terminalContextId &&
		payload.tabId === view.activeTab?.tabId;
	const panelZoneAt = (
		payload: WorkbenchPanelDragPayload,
		point: PointerDragPoint,
	): Extract<WorkbenchPanelContentDropZone, { kind: 'split' }> | null => {
		const tab = view.activeTab;
		if (element === null || drags === undefined || tab === null || tab.maximizedPanelId !== null) {
			return null;
		}
		if (
			payload.panelId === panel.id &&
			payload.tabId === tab.tabId &&
			payload.terminalContextId === drags.terminalContextId
		) {
			return null;
		}
		const direction = getPanelDropDirection(
			element.getBoundingClientRect(),
			{ x: point.clientX, y: point.clientY },
			'quarters',
		);
		return direction === null ? null : { direction, kind: 'split' };
	};
	const zoneAt = (
		payload: WorkbenchContentDragPayload,
		point: PointerDragPoint,
	): WorkbenchPanelContentDropZone | null => {
		const tab = view.activeTab;
		if (element === null || drags === undefined || tab === null || tab.maximizedPanelId !== null) {
			return null;
		}
		const own =
			payload.terminalContextId === drags.terminalContextId &&
			payload.tabId === tab.tabId &&
			payload.panelId === panel.id;
		const header = element.querySelector<HTMLElement>('[data-slot="workbench-panel-header"]');
		const headerBounds = header?.getBoundingClientRect();
		if (header !== null && headerBounds !== undefined && point.clientY < headerBounds.bottom) {
			const cells = [...header.querySelectorAll<HTMLElement>('[data-content-tab]')];
			if (cells.length === 0) return own ? null : { kind: 'join' };
			const before = cells.find((cell) => {
				const bounds = cell.getBoundingClientRect();
				return point.clientX < bounds.left + bounds.width / 2;
			});
			const index =
				before === undefined
					? panel.contents.length
					: panel.contents.findIndex(
							(content) => panelContentId(content) === before.dataset['contentTab'],
						);
			if (index < 0) return null;
			if (own) {
				const from = panel.contents.findIndex(
					(content) => panelContentId(content) === payload.contentId,
				);
				if (index === from || index === from + 1) return null;
			}
			return { index, kind: 'tabs', reorder: own };
		}
		const bounds = element.getBoundingClientRect();
		const top = headerBounds?.bottom ?? bounds.top;
		const direction = getPanelDropDirection(
			{
				bottom: bounds.bottom,
				height: bounds.bottom - top,
				left: bounds.left,
				right: bounds.right,
				top,
				width: bounds.width,
			},
			{ x: point.clientX, y: point.clientY },
			'quarters',
		);
		if (direction !== null) return own && payload.sole ? null : { direction, kind: 'split' };
		return own ? null : { kind: 'join' };
	};
	const over = useMemoizedFn((drag: PointerDrag, point: PointerDragPoint): boolean => {
		const content = WORKBENCH_CONTENT_DRAG.read(drag);
		const whole = content === undefined ? WORKBENCH_PANEL_DRAG.read(drag) : undefined;
		const payload = content ?? whole;
		// Its own Tab's layout moves a carried Panel, and floats it with Alt.
		if (payload === undefined || drags === undefined || (whole !== undefined && heldHere(whole))) {
			show(null);
			return false;
		}
		if (drag.modifiers.altKey) {
			show(null);
			drags.float.light(!payload.aloneInWindow);
			return !payload.aloneInWindow;
		}
		drags.float.light(false);
		let next: WorkbenchPanelContentDropZone | null = null;
		if (content !== undefined) next = zoneAt(content, point);
		else if (whole !== undefined) next = panelZoneAt(whole, point);
		show(next);
		return next !== null;
	});
	const leave = useMemoizedFn(() => {
		show(null);
		drags?.float.light(false);
	});
	const drop = useMemoizedFn((drag: PointerDrag, point: PointerDragPoint) => {
		leave();
		const content = WORKBENCH_CONTENT_DRAG.read(drag);
		const whole = content === undefined ? WORKBENCH_PANEL_DRAG.read(drag) : undefined;
		const tab = view.activeTab;
		const payload = content ?? whole;
		if (payload === undefined || drags === undefined || tab === null) return;
		if (drag.modifiers.altKey) {
			if (!payload.aloneInWindow) payload.move({ kind: 'float' });
			return;
		}
		const place = { tabId: tab.tabId, terminalContextId: drags.terminalContextId };
		if (whole !== undefined) {
			const side = panelZoneAt(whole, point);
			if (side === null) return;
			// Within its own Tab a Panel moves by that Tab's own move.
			if (whole.tabId === tab.tabId && whole.terminalContextId === drags.terminalContextId) {
				drags.movePanel(whole.panelId, panel.id, side.direction);
				return;
			}
			whole.move({ ...place, direction: side.direction, kind: 'split', targetPanelId: panel.id });
			return;
		}
		if (content === undefined) return;
		const target = zoneAt(content, point);
		if (target === null) return;
		content.move(
			target.kind === 'split'
				? { ...place, direction: target.direction, kind: 'split', targetPanelId: panel.id }
				: {
						...place,
						index: target.kind === 'tabs' ? target.index : undefined,
						kind: 'panel',
						panelId: panel.id,
					},
		);
	});
	const enabled = drags !== undefined;
	React.useEffect(() => {
		if (element === null || !enabled) return undefined;
		return registerPointerDropTarget(element, {
			drop,
			leave,
			over,
			takes: (drag) =>
				WORKBENCH_CONTENT_DRAG.read(drag) !== undefined ||
				WORKBENCH_PANEL_DRAG.read(drag) !== undefined,
		});
	}, [drop, element, enabled, leave, over]);
	return zone;
}
