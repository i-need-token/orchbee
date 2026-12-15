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
import { getPanelBodyDropDirection } from '../../../../../utils/getPanelBodyDropDirection';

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

/**
 * What a drag over a Panel carries: one content, or a whole Panel, which its own Tab's layout may
 * still carry over the Panels of that Tab.
 */
type WorkbenchPanelDropCargo =
	| { readonly content: WorkbenchContentDragPayload; readonly kind: 'content' }
	| { readonly held: boolean; readonly kind: 'panel'; readonly panel: WorkbenchPanelDragPayload };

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
 * pointer, which in its own Panel only moves it, and so do a whole Panel's contents, in order; over a
 * quarter of its body at an edge either becomes a new Panel on that side; over the rest of the body
 * either joins after the last content. While its own Tab's layout carries a whole Panel's drag, that
 * layout shows the splits among that Tab's Panels, which then take only its joins. A release that
 * would change nothing, a split of a content from a Panel it holds alone, a Panel over itself, and
 * any drop in a Tab whose Panel is maximized do not land. With Alt held a release floats what the
 * drag carries instead, which lights the place to float it. Returns where a release would go now.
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
	const cargoOf = (drag: PointerDrag): WorkbenchPanelDropCargo | null => {
		const content = WORKBENCH_CONTENT_DRAG.read(drag);
		if (content !== undefined) return { content, kind: 'content' };
		const whole = WORKBENCH_PANEL_DRAG.read(drag);
		if (whole === undefined) return null;
		const held =
			whole.heldByItsTab() &&
			whole.terminalContextId === drags?.terminalContextId &&
			whole.tabId === view.activeTab?.tabId;
		return { held, kind: 'panel', panel: whole };
	};
	const zoneAt = (
		cargo: WorkbenchPanelDropCargo,
		point: PointerDragPoint,
	): WorkbenchPanelContentDropZone | null => {
		const tab = view.activeTab;
		if (element === null || drags === undefined || tab === null || tab.maximizedPanelId !== null) {
			return null;
		}
		const source = cargo.kind === 'content' ? cargo.content : cargo.panel;
		const own =
			source.terminalContextId === drags.terminalContextId &&
			source.tabId === tab.tabId &&
			source.panelId === panel.id;
		if (cargo.kind === 'panel' && own) return null;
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
			if (own && cargo.kind === 'content') {
				const { contentId } = cargo.content;
				const from = panel.contents.findIndex((content) => panelContentId(content) === contentId);
				if (index === from || index === from + 1) return null;
			}
			return { index, kind: 'tabs', reorder: own };
		}
		const direction = getPanelBodyDropDirection(element, { x: point.clientX, y: point.clientY });
		if (direction !== null) {
			if (cargo.kind === 'panel') return cargo.held ? null : { direction, kind: 'split' };
			return own && cargo.content.sole ? null : { direction, kind: 'split' };
		}
		return own ? null : { kind: 'join' };
	};
	const over = useMemoizedFn((drag: PointerDrag, point: PointerDragPoint): boolean => {
		const cargo = cargoOf(drag);
		if (cargo === null || drags === undefined) {
			show(null);
			return false;
		}
		const held = cargo.kind === 'panel' && cargo.held;
		if (drag.modifiers.altKey) {
			show(null);
			// Its own Tab's layout floats a Panel it carries.
			if (held) return false;
			const { aloneInWindow } = cargo.kind === 'content' ? cargo.content : cargo.panel;
			drags.float.light(!aloneInWindow);
			return !aloneInWindow;
		}
		if (!held) drags.float.light(false);
		const next = zoneAt(cargo, point);
		show(next);
		return next !== null;
	});
	const leave = useMemoizedFn(() => {
		show(null);
		drags?.float.light(false);
	});
	const drop = useMemoizedFn((drag: PointerDrag, point: PointerDragPoint) => {
		leave();
		const cargo = cargoOf(drag);
		const tab = view.activeTab;
		if (cargo === null || drags === undefined || tab === null) return;
		const source = cargo.kind === 'content' ? cargo.content : cargo.panel;
		if (drag.modifiers.altKey) {
			if (!source.aloneInWindow) source.move({ kind: 'float' });
			return;
		}
		const target = zoneAt(cargo, point);
		if (target === null) return;
		const place = { tabId: tab.tabId, terminalContextId: drags.terminalContextId };
		if (target.kind !== 'split') {
			source.move({
				...place,
				index: target.kind === 'tabs' ? target.index : undefined,
				kind: 'panel',
				panelId: panel.id,
			});
			return;
		}
		// Within its own Tab a Panel moves by that Tab's own move.
		if (
			cargo.kind === 'panel' &&
			cargo.panel.tabId === tab.tabId &&
			cargo.panel.terminalContextId === drags.terminalContextId
		) {
			drags.movePanel(cargo.panel.panelId, panel.id, target.direction);
			return;
		}
		source.move({ ...place, direction: target.direction, kind: 'split', targetPanelId: panel.id });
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
