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
	workbenchAreaDropSide,
	type WorkbenchAreaDragPayload,
	type WorkbenchAreaSide,
	type WorkbenchTabDragPayload,
} from '../../../model/workbench-area-drag';
import type { WorkbenchFloatDrop } from '../../../model/WorkbenchFloatDrop';
import type { WorkbenchTabRowDrag } from '../../../model/WorkbenchTabRowDrag';
import type { WorkbenchAreaReference } from '../../../types/workbench-authority';
import type { WorkbenchDragGhost } from '../../../types/workbench-drag-ghost';
import { placeAfterShownTab } from '../../../utils/placeAfterShownTab';

/** The half of the Area a release would take, on `side`, for what `ghost` shows. */
interface WorkbenchAreaDropPlace {
	/** Null for the File Bar. */
	readonly ghost: WorkbenchDragGhost | null;
	readonly side: WorkbenchAreaSide;
}

/** Starts the move a release makes, which settles once the Session answered it. */
type AreaDropMove = () => Promise<unknown> | undefined;

/** What a drag over the Area would do. */
type AreaDropAnswer =
	/** A release puts it in the floating window, which shows that. */
	| { readonly kind: 'floats'; readonly land: AreaDropMove }
	/** A release joins the Area's Tabs, at the boundary `index` among them. */
	| {
			readonly index: number;
			readonly kind: 'joins';
			readonly land: AreaDropMove;
			readonly pinned: boolean;
	  }
	/** A release never lands. */
	| { readonly kind: 'refused' }
	/** A release takes the half of the Area on `side`. */
	| { readonly kind: 'side'; readonly land: AreaDropMove; readonly side: WorkbenchAreaSide };

const REFUSED: AreaDropAnswer = { kind: 'refused' };
/** What a docked Area of Tabs shows below its Tab row. */
const AREA_CONTENT = '[data-slot="workbench-tab-content"]';

export interface UseWorkbenchAreaDropOptions {
	readonly area: WorkbenchAreaReference;
	/** Whether the Area stands in the layout, whose edges make new Areas; a floating window's have none. */
	readonly docked: boolean;
	readonly float: WorkbenchFloatDrop;
	readonly rowDrag: WorkbenchTabRowDrag;
	/** The Area's Tabs; null for the File Bar. */
	readonly tabModel: TabModel | null;
	/** The Workspace the Area belongs to. */
	readonly workspaceId: string;
}

/**
 * Lets a whole Tab, or a Tab Group, dragged out of its Tab row drop on `element`, an Area, past the
 * Area's own Tab row: in a docked Area, the quarter at an edge makes a new Area of Tabs on that side;
 * the middle, and the whole of a floating window's, joins the Area right after the Tab it shows, a
 * pinned Tab after the pinned ones. Over its own docked Area, away from an edge that takes it, a Tab
 * goes to the floating window, as a Tab dragged off a browser's row becomes a window. The File Bar's
 * middle refuses it with the no-drop pointer, as do the edges of an Area of another Workspace and its
 * own Area in the floating window. A whole docked Area dragged here moves to the side whose edge the
 * pointer is at, and over the middle of another Area of Tabs merges into it; the File Bar on a left or
 * right edge that is the layout's own docks along that side of the whole layout instead, as Move File
 * Bar Left or Right does. Its own Area, a move that leaves the layout as it is, and the File Bar's
 * middle, or the File Bar's drag over any middle, refuse it. With Alt held a release moves a Tab or a
 * Tab Group into the floating window wherever it is. Returns the half of the Area a release would take
 * now; what joins the Area shows in the row, and what floats at the floating window's place.
 */
export function useWorkbenchAreaDrop(
	element: HTMLElement | null,
	{ area, docked, float, rowDrag, tabModel, workspaceId }: UseWorkbenchAreaDropOptions,
): WorkbenchAreaDropPlace | null {
	const [place, setPlace] = React.useState<WorkbenchAreaDropPlace | null>(null);
	const tabsId = area.kind === 'tabs' ? area.terminalContextId : null;
	React.useEffect(() => {
		if (element === null) return undefined;
		const target: WorkbenchAreaReference =
			tabsId === null ? { kind: 'file-bar' } : { kind: 'tabs', terminalContextId: tabsId };
		/** Shows what a release now does with `ghost`; null shows nothing. */
		const show = (next: AreaDropAnswer | null, ghost: WorkbenchDragGhost | null) => {
			setPlace((current) => {
				if (next?.kind !== 'side') return null;
				const { side } = next;
				return current?.side === side && current.ghost === ghost ? current : { ghost, side };
			});
			rowDrag.land(
				next?.kind === 'joins' && ghost !== null && tabsId !== null
					? {
							ghost,
							index: next.index,
							overContent: true,
							pinned: next.pinned,
							terminalContextId: tabsId,
						}
					: null,
			);
			float.light(next?.kind === 'floats');
		};
		// The row above what an Area of Tabs shows is a place of its own, so the edges are those of what
		// it shows.
		const sideOf = (point: PointerDragPoint) =>
			docked
				? workbenchAreaDropSide(
						(element.querySelector(AREA_CONTENT) ?? element).getBoundingClientRect(),
						point,
					)
				: null;
		const floats = (payload: WorkbenchTabDragPayload): AreaDropAnswer =>
			payload.inFloatingWindow
				? REFUSED
				: { kind: 'floats', land: () => payload.move({ kind: 'float' }) };
		const answerTab = (
			payload: WorkbenchTabDragPayload,
			point: PointerDragPoint,
		): AreaDropAnswer => {
			const own = payload.terminalContextId === tabsId;
			const side = sideOf(point);
			if (side !== null && !(own && payload.aloneInArea)) {
				if (payload.workspaceId !== workspaceId) return REFUSED;
				return {
					kind: 'side',
					land: () => payload.move({ direction: side, kind: 'new-area', target }),
					side,
				};
			}
			if (own) return floats(payload);
			if (tabsId === null || tabModel === null) return REFUSED;
			const tabs = tabModel.getSnapshot();
			const { pinned } = payload;
			const index = pinned
				? tabs.tabs.filter((tab) => tab.pinned).length
				: placeAfterShownTab(tabs, false);
			return {
				index,
				kind: 'joins',
				land: () => payload.move({ index, kind: 'area', terminalContextId: tabsId }),
				pinned,
			};
		};
		const answerArea = (
			payload: WorkbenchAreaDragPayload,
			point: PointerDragPoint,
		): AreaDropAnswer => {
			if (payload.workspaceId !== workspaceId) return REFUSED;
			const side = sideOf(point);
			if (side !== null) {
				const drop = payload.edgeDrop(target, side);
				if (drop === null) return REFUSED;
				return {
					kind: 'side',
					land: () =>
						payload.relocate(
							drop.kind === 'layout-edge'
								? { direction: drop.side, kind: 'edge' }
								: { direction: drop.side, kind: 'edge', target: drop.target },
						),
					side,
				};
			}
			const { area: moved } = payload;
			if (
				tabsId === null ||
				tabModel === null ||
				moved.kind !== 'tabs' ||
				moved.terminalContextId === tabsId
			) {
				return REFUSED;
			}
			return {
				index: tabModel.getSnapshot().tabs.length,
				kind: 'joins',
				land: () => payload.merge(tabsId),
				pinned: false,
			};
		};
		const answer = (drag: PointerDrag, point: PointerDragPoint): AreaDropAnswer | null => {
			const tab = WORKBENCH_TAB_DRAG.read(drag);
			if (tab !== undefined) return drag.modifiers.altKey ? floats(tab) : answerTab(tab, point);
			const dragged = WORKBENCH_AREA_DRAG.read(drag);
			return dragged === undefined ? null : answerArea(dragged, point);
		};
		return registerPointerDropTarget(element, {
			drop: (drag, point) => {
				const next = answer(drag, point);
				const move = next === null || next.kind === 'refused' ? undefined : next.land();
				if (move === undefined) show(null, null);
				return move;
			},
			leave: () => {
				show(null, null);
			},
			over: (drag, point) => {
				const next = answer(drag, point);
				const carried = WORKBENCH_TAB_DRAG.read(drag) ?? WORKBENCH_AREA_DRAG.read(drag);
				show(next, carried?.ghost ?? null);
				if (next === null) return false;
				return next.kind === 'refused' ? 'forbidden' : true;
			},
			takes: (drag) =>
				WORKBENCH_TAB_DRAG.read(drag) !== undefined || WORKBENCH_AREA_DRAG.read(drag) !== undefined,
		});
	}, [docked, element, float, rowDrag, tabModel, tabsId, workspaceId]);
	return place;
}
