import * as React from 'react';

import { registerPointerDropTarget } from '../../../../pointer-drag';
import {
	WORKBENCH_CONTENT_DRAG,
	type WorkbenchContentDragPayload,
} from '../../../model/workbench-content-drag';
import type { WorkbenchFloatDrop } from '../../../model/WorkbenchFloatDrop';

/** What an Area's Tab row needs to take a dragged content as a new Tab. */
export interface WorkbenchTabRowContentDrops {
	readonly float: WorkbenchFloatDrop;
	/** The line over the row that says what a release does. */
	readonly hint: string;
}

/**
 * Lets a dragged content drop on `element`, the Tab row of the Area `terminalContextId`, as a new
 * Tab at the row's end, except a content alone in a Tab of this very Area, which a new Tab of its
 * own would leave as it is. With Alt held a release floats the content instead, which lights the
 * place to float it. Returns whether a release would land a new Tab now.
 */
export function useWorkbenchTabRowContentDrop(
	element: HTMLElement | null,
	drops: WorkbenchTabRowContentDrops | undefined,
	terminalContextId: string | undefined,
): boolean {
	const [lit, setLit] = React.useState(false);
	const float = drops?.float;
	React.useEffect(() => {
		if (element === null || float === undefined || terminalContextId === undefined) {
			return undefined;
		}
		const lands = (payload: WorkbenchContentDragPayload) =>
			payload.terminalContextId !== terminalContextId || !payload.aloneInTab;
		return registerPointerDropTarget(element, {
			drop: (drag) => {
				setLit(false);
				float.light(false);
				const payload = WORKBENCH_CONTENT_DRAG.read(drag);
				if (payload === undefined) return;
				if (drag.modifiers.altKey) {
					if (!payload.aloneInWindow) payload.move({ kind: 'float' });
					return;
				}
				if (lands(payload)) payload.move({ kind: 'new-tab', terminalContextId });
			},
			leave: () => {
				setLit(false);
				float.light(false);
			},
			over: (drag) => {
				const payload = WORKBENCH_CONTENT_DRAG.read(drag);
				if (payload === undefined) return false;
				if (drag.modifiers.altKey) {
					setLit(false);
					float.light(!payload.aloneInWindow);
					return !payload.aloneInWindow;
				}
				float.light(false);
				const landed = lands(payload);
				setLit(landed);
				return landed;
			},
			takes: (drag) => WORKBENCH_CONTENT_DRAG.read(drag) !== undefined,
		});
	}, [element, float, terminalContextId]);
	return lit;
}
