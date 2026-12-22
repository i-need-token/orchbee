import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import {
	registerPointerDropTarget,
	type PointerDrag,
	type PointerDragPoint,
} from '../../../../../../../../pointer-drag';
import {
	WORKBENCH_PANEL_DRAG,
	type WorkbenchPanelDragPayload,
} from '../../../../../../../model/workbench-content-drag';
import type { WorkbenchDragGhost } from '../../../../../../../types/workbench-drag-ghost';
import type { PanelLeaf, PanelSplitDirection } from '../../../../../model/panel-workspace-state';
import type { WorkbenchPanelWorkspaceView } from '../../../../../types/panel-workspace-view';
import { getPanelBodyDropDirection } from '../../../../../utils/getPanelBodyDropDirection';

/** Where a dragged whole Panel released over a Panel would go. */
type ContentDropZone =
	/** It becomes a new Tab of this Panel's Area, right after the Tab the Area shows. */
	| { readonly kind: 'new-tab' }
	/** It stands on that side of this Panel. */
	| { readonly direction: PanelSplitDirection; readonly kind: 'split' };

/** The side of this Panel where a release puts the dragged one, which this Panel shows. */
export interface WorkbenchPanelContentDropPlace {
	readonly direction: PanelSplitDirection;
	readonly ghost: WorkbenchDragGhost;
}

/**
 * Lets a dragged whole Panel drop on `panel`, a Panel of the active Tab, while the authority moves
 * Panels between Tabs and Areas. Over a quarter of its body at an edge it stands on that side; over
 * its title bar or the rest of its body it becomes a new Tab of this Area right after the Tab shown
 * here. The pointer tells which, except that while its own Tab's layout carries the drag its aim, as
 * `aimPanelDrag` says, takes the title bar for the top of the body. While its own Tab's layout carries the drag, that layout shows the splits
 * among that Tab's Panels, which then take only the new Tab, and `element` is the place the Panel
 * stands as. A Panel over itself, where the layout would leave it as it is, refuses with the no-drop
 * pointer, and any drop in a Tab whose Panel is maximized does not land. With Alt held a release
 * moves the Panel into the floating window instead, which lights that window's drop place. Returns
 * the side of this Panel a release would take now; a new Tab shows in the Area's Tab row and over all
 * the Area shows.
 */
export function useWorkbenchPanelContentDrop(
	element: HTMLElement | null,
	panel: PanelLeaf,
	view: WorkbenchPanelWorkspaceView,
): WorkbenchPanelContentDropPlace | null {
	const [place, setPlace] = React.useState<WorkbenchPanelContentDropPlace | null>(null);
	const drags = view.contentDrags;
	const show = (next: ContentDropZone | null, ghost: WorkbenchDragGhost | null = null) => {
		setPlace((current) => {
			if (next?.kind !== 'split' || ghost === null) return null;
			const { direction } = next;
			return current?.direction === direction && current.ghost === ghost
				? current
				: { direction, ghost };
		});
		if (drags === undefined) return;
		const { placeInRow, rowDrag, terminalContextId } = drags;
		rowDrag.land(
			next?.kind === 'new-tab' && ghost !== null
				? { ghost, index: placeInRow(), overContent: true, pinned: false, terminalContextId }
				: null,
		);
	};
	/** Whether its own Tab's layout still carries the drag of `source` over this Panel's Tab. */
	const heldHere = (source: WorkbenchPanelDragPayload) =>
		source.heldByItsTab() &&
		source.terminalContextId === drags?.terminalContextId &&
		source.tabId === view.activeTab?.tabId;
	/** Whether `source` is this Panel's own drag. */
	const ownDrag = (source: WorkbenchPanelDragPayload) =>
		source.terminalContextId === drags?.terminalContextId &&
		source.tabId === view.activeTab?.tabId &&
		source.panelId === panel.id;
	const zoneAt = (
		source: WorkbenchPanelDragPayload,
		point: PointerDragPoint,
	): ContentDropZone | null => {
		const tab = view.activeTab;
		if (element === null || drags === undefined || tab === null || tab.maximizedPanelId !== null) {
			return null;
		}
		if (ownDrag(source)) return null;
		const header = element.querySelector<HTMLElement>('[data-slot="workbench-panel-header"]');
		const overHeader = header !== null && point.clientY < header.getBoundingClientRect().bottom;
		const direction = overHeader
			? null
			: getPanelBodyDropDirection(element, { x: point.clientX, y: point.clientY });
		if (direction === null) return { kind: 'new-tab' };
		return heldHere(source) ? null : { direction, kind: 'split' };
	};
	const over = useMemoizedFn(
		(drag: PointerDrag, point: PointerDragPoint): boolean | 'forbidden' => {
			const source = WORKBENCH_PANEL_DRAG.read(drag);
			if (source === undefined || drags === undefined) {
				show(null);
				return false;
			}
			const held = heldHere(source);
			if (drag.modifiers.altKey) {
				show(null);
				// Its own Tab's layout floats a Panel it carries.
				if (held) return false;
				drags.float.light(!source.inFloatingWindow);
				return !source.inFloatingWindow;
			}
			if (!held) drags.float.light(false);
			// The place the layout shows it would go takes the release there, which the layout lands.
			if (ownDrag(source)) {
				show(null);
				return held && view.panelDrag.dropTarget !== null ? false : 'forbidden';
			}
			const next = zoneAt(source, point);
			show(next, source.ghost);
			return next !== null;
		},
	);
	const leave = useMemoizedFn(() => {
		show(null);
		drags?.float.light(false);
	});
	/** Starts the move a release of `drag` at `point` makes; undefined where it makes none. */
	const land = (drag: PointerDrag, point: PointerDragPoint): Promise<unknown> | undefined => {
		const source = WORKBENCH_PANEL_DRAG.read(drag);
		const tab = view.activeTab;
		if (source === undefined || drags === undefined || tab === null) return undefined;
		if (drag.modifiers.altKey) {
			return source.inFloatingWindow ? undefined : source.move({ kind: 'float' });
		}
		const target = zoneAt(source, point);
		if (target === null) return undefined;
		const { terminalContextId } = drags;
		if (target.kind === 'new-tab') {
			return source.move({ index: drags.placeInRow(), kind: 'new-tab', terminalContextId });
		}
		// Within its own Tab a Panel moves by that Tab's own move.
		if (source.tabId === tab.tabId && source.terminalContextId === terminalContextId) {
			return drags.movePanel(source.panelId, panel.id, target.direction);
		}
		return source.move({
			direction: target.direction,
			kind: 'split',
			tabId: tab.tabId,
			targetPanelId: panel.id,
			terminalContextId,
		});
	};
	const drop = useMemoizedFn((drag: PointerDrag, point: PointerDragPoint) => {
		const move = land(drag, point);
		if (move === undefined) leave();
		return move;
	});
	const enabled = drags !== undefined;
	React.useEffect(() => {
		if (element === null || !enabled) return undefined;
		return registerPointerDropTarget(element, {
			byImage: true,
			drop,
			leave,
			over,
			takes: (drag) => WORKBENCH_PANEL_DRAG.read(drag) !== undefined,
		});
	}, [drop, element, enabled, leave, over]);
	return place;
}
