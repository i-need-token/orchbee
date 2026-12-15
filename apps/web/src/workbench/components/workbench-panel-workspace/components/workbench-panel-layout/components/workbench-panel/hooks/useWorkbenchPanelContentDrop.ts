import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import {
	registerPointerDropTarget,
	type PointerDrag,
	type PointerDragPoint,
} from '../../../../../../../../pointer-drag';
import {
	WORKBENCH_CONTENT_DRAG,
	type WorkbenchContentDragPayload,
} from '../../../../../../../model/workbench-content-drag';
import {
	panelContentId,
	type PanelLeaf,
	type PanelSplitDirection,
} from '../../../../../model/panel-workspace-state';
import type { WorkbenchPanelWorkspaceView } from '../../../../../types/panel-workspace-view';
import { getPanelDropDirection } from '../../../../../utils/getPanelDropDirection';

/** Where a dragged content released over a Panel would go, which the Panel shows. */
export type WorkbenchPanelContentDropZone =
	/** It joins the Panel after its last content. */
	| { readonly kind: 'join' }
	/**
	 * It joins the Panel among its tabs at `index`, before the content there or after the last one;
	 * in its own Panel it only moves there.
	 */
	| { readonly index: number; readonly kind: 'tabs'; readonly reorder: boolean }
	/** It becomes a new Panel on that side of this one. */
	| { readonly direction: PanelSplitDirection; readonly kind: 'split' };

/** How much of a Panel's body each edge takes for a split, as an editor group's edges in VS Code. */
const CONTENT_EDGE_RATIO = 0.25;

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
 * Lets a dragged content drop on `panel`, a Panel of the active Tab, while the authority moves
 * contents. Over its title bar the content joins at the tab boundary nearest the pointer, which in
 * its own Panel only moves it; over a quarter of its body at an edge it becomes a new Panel on that
 * side; elsewhere it joins after the last content. A release that would change nothing, a split of
 * a content from a Panel it holds alone, and any drop in a Tab whose Panel is maximized do not land.
 * With Alt held a release floats the content instead, which lights the place to float it. Returns
 * where a release would go now.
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
			CONTENT_EDGE_RATIO,
		);
		if (direction !== null) return own && payload.sole ? null : { direction, kind: 'split' };
		return own ? null : { kind: 'join' };
	};
	const over = useMemoizedFn((drag: PointerDrag, point: PointerDragPoint): boolean => {
		const payload = WORKBENCH_CONTENT_DRAG.read(drag);
		if (payload === undefined || drags === undefined) return false;
		if (drag.modifiers.altKey) {
			show(null);
			drags.float.light(!payload.aloneInWindow);
			return !payload.aloneInWindow;
		}
		drags.float.light(false);
		const next = zoneAt(payload, point);
		show(next);
		return next !== null;
	});
	const leave = useMemoizedFn(() => {
		show(null);
		drags?.float.light(false);
	});
	const drop = useMemoizedFn((drag: PointerDrag, point: PointerDragPoint) => {
		leave();
		const payload = WORKBENCH_CONTENT_DRAG.read(drag);
		const tab = view.activeTab;
		if (payload === undefined || drags === undefined || tab === null) return;
		if (drag.modifiers.altKey) {
			if (!payload.aloneInWindow) payload.move({ kind: 'float' });
			return;
		}
		const target = zoneAt(payload, point);
		if (target === null) return;
		const place = { tabId: tab.tabId, terminalContextId: drags.terminalContextId };
		payload.move(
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
			takes: (drag) => WORKBENCH_CONTENT_DRAG.read(drag) !== undefined,
		});
	}, [drop, element, enabled, leave, over]);
	return zone;
}
