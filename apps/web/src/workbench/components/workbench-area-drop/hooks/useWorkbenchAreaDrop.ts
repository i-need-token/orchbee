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
import type { WorkbenchAreaReference } from '../../../types/workbench-authority';

/** What the Area shows while a drag is over it. */
export type WorkbenchAreaDropZone =
	/** A release joins the Area, at its end. */
	| { readonly kind: 'middle' }
	/** A release takes the half of the Area on `side`. */
	| { readonly kind: 'side'; readonly side: WorkbenchAreaSide };

/** What a drag over the Area would do: land there, or nothing, or never. */
type AreaDropAnswer =
	| { readonly kind: 'lands'; readonly land: () => void; readonly zone: WorkbenchAreaDropZone }
	| { readonly kind: 'refused' };

const REFUSED: AreaDropAnswer = { kind: 'refused' };
const MIDDLE: WorkbenchAreaDropZone = { kind: 'middle' };

function zoneKey(zone: WorkbenchAreaDropZone | null): string {
	if (zone === null) return '';
	return zone.kind === 'side' ? `side:${zone.side}` : 'middle';
}

interface UseWorkbenchAreaDropOptions {
	readonly area: WorkbenchAreaReference;
	/** Whether the Area stands in the layout, whose edges make new Areas; a floating window's have none. */
	readonly docked: boolean;
	readonly float: WorkbenchFloatDrop;
	/** The Workspace the Area belongs to. */
	readonly workspaceId: string;
}

/**
 * Lets a whole Tab, or a Tab Group, dragged out of its Tab row drop on `element`, an Area's content:
 * in a docked Area, the quarter at an edge makes a new Area of Tabs on that side; the middle, and the
 * whole of a floating window's, joins the Area at its end. The File Bar's middle and the Tab's own
 * Area's middle refuse it with the no-drop pointer, as do the edges of an Area of another Workspace and
 * the edges of the docked Area the Tab alone fills. A whole docked Area dragged here moves to the side
 * whose edge the pointer is at, and over the middle of another Area of Tabs merges into it; the File
 * Bar on a left or right edge that is the layout's own docks along that side of the whole layout
 * instead, as Move File Bar Left or Right does. Its own Area, a move that leaves the layout as it is,
 * and the File Bar's middle, or the File Bar's drag over any middle, refuse it. With Alt held a
 * release moves a Tab or a Tab Group into the floating window instead, which lights that window's drop
 * place. Returns what the Area shows.
 */
export function useWorkbenchAreaDrop(
	element: HTMLElement | null,
	{ area, docked, float, workspaceId }: UseWorkbenchAreaDropOptions,
): WorkbenchAreaDropZone | null {
	const [zone, setZone] = React.useState<WorkbenchAreaDropZone | null>(null);
	const tabsId = area.kind === 'tabs' ? area.terminalContextId : null;
	React.useEffect(() => {
		if (element === null) return undefined;
		const target: WorkbenchAreaReference =
			tabsId === null ? { kind: 'file-bar' } : { kind: 'tabs', terminalContextId: tabsId };
		let shown = '';
		const show = (next: WorkbenchAreaDropZone | null) => {
			const key = zoneKey(next);
			if (key === shown) return;
			shown = key;
			setZone(next);
		};
		const sideOf = (point: PointerDragPoint) =>
			docked ? workbenchAreaDropSide(element.getBoundingClientRect(), point) : null;
		const answerTab = (payload: WorkbenchTabDragPayload, point: PointerDragPoint) => {
			const own = payload.terminalContextId === tabsId;
			const side = sideOf(point);
			if (side !== null) {
				if (payload.workspaceId !== workspaceId || (own && payload.aloneInArea)) return REFUSED;
				return {
					kind: 'lands',
					land: () => {
						payload.move({ direction: side, kind: 'new-area', target });
					},
					zone: { kind: 'side', side },
				} as const;
			}
			if (tabsId === null || own) return REFUSED;
			return {
				kind: 'lands',
				land: () => {
					payload.move({ kind: 'area', terminalContextId: tabsId });
				},
				zone: MIDDLE,
			} as const;
		};
		const answerArea = (payload: WorkbenchAreaDragPayload, point: PointerDragPoint) => {
			if (payload.workspaceId !== workspaceId) return REFUSED;
			const side = sideOf(point);
			if (side !== null) {
				const drop = payload.edgeDrop(target, side);
				if (drop === null) return REFUSED;
				return {
					kind: 'lands',
					land: () => {
						payload.relocate(
							drop.kind === 'layout-edge'
								? { direction: drop.side, kind: 'edge' }
								: { direction: drop.side, kind: 'edge', target: drop.target },
						);
					},
					zone: { kind: 'side', side },
				} as const;
			}
			const { area: moved } = payload;
			if (tabsId === null || moved.kind !== 'tabs' || moved.terminalContextId === tabsId) {
				return REFUSED;
			}
			return {
				kind: 'lands',
				land: () => {
					payload.merge(tabsId);
				},
				zone: MIDDLE,
			} as const;
		};
		const answer = (drag: PointerDrag, point: PointerDragPoint): AreaDropAnswer | null => {
			const tab = WORKBENCH_TAB_DRAG.read(drag);
			if (tab !== undefined) return answerTab(tab, point);
			const dragged = WORKBENCH_AREA_DRAG.read(drag);
			return dragged === undefined ? null : answerArea(dragged, point);
		};
		/** The Tab a release with Alt held moves into the floating window; undefined without one. */
		const floating = (drag: PointerDrag): WorkbenchTabDragPayload | undefined =>
			drag.modifiers.altKey ? WORKBENCH_TAB_DRAG.read(drag) : undefined;
		return registerPointerDropTarget(element, {
			drop: (drag, point) => {
				show(null);
				float.light(false);
				const floated = floating(drag);
				if (floated !== undefined) {
					if (!floated.inFloatingWindow) floated.move({ kind: 'float' });
					return;
				}
				const next = answer(drag, point);
				if (next?.kind === 'lands') next.land();
			},
			leave: () => {
				show(null);
				float.light(false);
			},
			over: (drag, point) => {
				const floated = floating(drag);
				if (floated !== undefined) {
					show(null);
					float.light(!floated.inFloatingWindow);
					return !floated.inFloatingWindow;
				}
				float.light(false);
				const next = answer(drag, point);
				if (next === null) {
					show(null);
					return false;
				}
				if (next.kind === 'refused') {
					show(null);
					return 'forbidden';
				}
				show(next.zone);
				return true;
			},
			takes: (drag) =>
				WORKBENCH_TAB_DRAG.read(drag) !== undefined || WORKBENCH_AREA_DRAG.read(drag) !== undefined,
		});
	}, [docked, element, float, tabsId, workspaceId]);
	return zone;
}
