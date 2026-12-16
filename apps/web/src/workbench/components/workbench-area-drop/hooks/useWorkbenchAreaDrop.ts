import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl, workbenchTabMessages } from '@orchbee/i18n';
import * as React from 'react';

import {
	registerPointerDropTarget,
	type PointerDrag,
	type PointerDragPoint,
} from '../../../../pointer-drag';
import {
	WORKBENCH_TAB_DRAG,
	workbenchAreaDropSide,
	type WorkbenchAreaSide,
	type WorkbenchTabDragPayload,
} from '../../../model/workbench-area-drag';
import type { WorkbenchFloatDrop } from '../../../model/WorkbenchFloatDrop';
import type { WorkbenchAreaReference } from '../../../types/workbench-authority';

/** What the Area shows while a drag is over it. */
export type WorkbenchAreaDropZone =
	/** A release joins the Area, at its end. */
	| { readonly hint: string; readonly kind: 'middle' }
	/** A release takes the half of the Area on `side`. */
	| { readonly hint: string; readonly kind: 'side'; readonly side: WorkbenchAreaSide };

/** What a drag over the Area would do: land there, or nothing, or never. */
type AreaDropAnswer =
	| { readonly kind: 'lands'; readonly land: () => void; readonly zone: WorkbenchAreaDropZone }
	| { readonly kind: 'refused' };

const REFUSED: AreaDropAnswer = { kind: 'refused' };

function zoneKey(zone: WorkbenchAreaDropZone | null): string {
	if (zone === null) return '';
	return zone.kind === 'side' ? `side:${zone.side}:${zone.hint}` : `middle:${zone.hint}`;
}

interface UseWorkbenchAreaDropOptions {
	readonly area: WorkbenchAreaReference;
	/** The Area's name, the title of the Tab it shows, as its menu names it. */
	readonly areaName: () => string;
	readonly float: WorkbenchFloatDrop;
	/** The Workspace the Area belongs to. */
	readonly workspaceId: string;
}

/**
 * Lets a whole Tab, or a Tab Group, dragged out of its Tab row drop on `element`, a docked Area: the
 * quarter at an edge makes a new Area of Tabs on that side, and the middle joins the Area at its end.
 * The File Bar's middle and the Tab's own Area's middle refuse it with the no-drop pointer, as do the
 * edges of an Area of another Workspace and the edges of the docked Area the Tab alone fills. With Alt
 * held a release floats it instead, which lights the place to float it. Returns what the Area shows.
 */
export function useWorkbenchAreaDrop(
	element: HTMLElement | null,
	{ area, areaName, float, workspaceId }: UseWorkbenchAreaDropOptions,
): WorkbenchAreaDropZone | null {
	const intl = useOrchbeeIntl();
	const nameOf = useMemoizedFn(areaName);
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
		const sideHint = (side: WorkbenchAreaSide) =>
			intl.formatMessage(
				{
					above: workbenchTabMessages.tabDropNewAreaAbove,
					below: workbenchTabMessages.tabDropNewAreaBelow,
					left: workbenchTabMessages.tabDropNewAreaLeft,
					right: workbenchTabMessages.tabDropNewAreaRight,
				}[side],
			);
		const answerTab = (payload: WorkbenchTabDragPayload, point: PointerDragPoint) => {
			const own = payload.terminalContextId === tabsId;
			const side = workbenchAreaDropSide(element.getBoundingClientRect(), point);
			if (side !== null) {
				if (payload.workspaceId !== workspaceId || (own && payload.aloneInArea)) return REFUSED;
				return {
					kind: 'lands',
					land: () => {
						payload.move({ direction: side, kind: 'new-area', target });
					},
					zone: { hint: sideHint(side), kind: 'side', side },
				} as const;
			}
			if (tabsId === null || own) return REFUSED;
			return {
				kind: 'lands',
				land: () => {
					payload.move({ kind: 'area', terminalContextId: tabsId });
				},
				zone: {
					hint: intl.formatMessage(workbenchTabMessages.tabDropArea, { name: nameOf() }),
					kind: 'middle',
				},
			} as const;
		};
		const answer = (drag: PointerDrag, point: PointerDragPoint): AreaDropAnswer | null => {
			const tab = WORKBENCH_TAB_DRAG.read(drag);
			return tab === undefined ? null : answerTab(tab, point);
		};
		/** Whether floating what the drag carries would change something. */
		const floats = (drag: PointerDrag): boolean =>
			WORKBENCH_TAB_DRAG.read(drag)?.aloneInWindow === false;
		return registerPointerDropTarget(element, {
			drop: (drag, point) => {
				show(null);
				float.light(false);
				if (drag.modifiers.altKey) {
					if (floats(drag)) WORKBENCH_TAB_DRAG.read(drag)?.move({ kind: 'float' });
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
				if (drag.modifiers.altKey) {
					show(null);
					const lands = floats(drag);
					float.light(lands);
					return lands;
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
			takes: (drag) => WORKBENCH_TAB_DRAG.read(drag) !== undefined,
		});
	}, [element, float, intl, nameOf, tabsId, workspaceId]);
	return zone;
}
