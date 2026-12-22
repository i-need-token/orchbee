import * as React from 'react';

import { registerPointerDropTarget, type PointerDrag } from '../../../pointer-drag';
import { WORKBENCH_AREA_DRAG, WORKBENCH_TAB_DRAG } from '../../model/workbench-area-drag';
import { WORKBENCH_PANEL_DRAG } from '../../model/workbench-content-drag';
import type { WorkbenchFloatDrop } from '../../model/WorkbenchFloatDrop';
import styles from './WorkbenchFloatDropZone.module.css';

interface WorkbenchFloatDropZoneProps {
	readonly float: WorkbenchFloatDrop;
}

/**
 * How what `drag` carries goes into the floating window; null where it cannot, as what is in it
 * already, and undefined for a drag of anything else.
 */
function floatOf(drag: PointerDrag): (() => Promise<unknown> | undefined) | null | undefined {
	const area = WORKBENCH_AREA_DRAG.read(drag);
	if (area !== undefined) return area.float;
	const carried = WORKBENCH_PANEL_DRAG.read(drag) ?? WORKBENCH_TAB_DRAG.read(drag);
	if (carried === undefined) return undefined;
	return carried.inFloatingWindow ? null : () => carried.move({ kind: 'float' });
}

/**
 * The place where a drag of a Panel, a whole Tab or a whole Area drops into the Workspace's floating
 * window: all of its picture in picture, or of the place a closed one offers, which this lies over,
 * drawing nothing, while such a drag runs. It lights up while a release would move what the drag
 * carries there, over it or with Alt held anywhere. A Panel's drag finds the place by its slot while
 * its own Tab's layout carries it.
 */
export function WorkbenchFloatDropZone({ float }: WorkbenchFloatDropZoneProps): React.ReactNode {
	const [element, setElement] = React.useState<HTMLDivElement | null>(null);
	React.useEffect(() => {
		if (element === null) return undefined;
		return registerPointerDropTarget(element, {
			drop: (drag) => {
				const move = floatOf(drag)?.();
				if (move === undefined) float.light(false);
				return move;
			},
			leave: () => {
				float.light(false);
			},
			over: (drag) => {
				const lands = typeof floatOf(drag) === 'function';
				float.light(lands);
				return lands;
			},
			takes: (drag) => floatOf(drag) !== undefined,
		});
	}, [element, float]);
	return (
		<div
			aria-hidden='true'
			className={styles['root']}
			data-slot='workbench-float-drop'
			ref={setElement}
		/>
	);
}
