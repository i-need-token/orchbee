import * as React from 'react';

import { registerPointerDropTarget, type PointerDrag } from '../../../pointer-drag';
import { WORKBENCH_TAB_DRAG } from '../../model/workbench-area-drag';
import { WORKBENCH_PANEL_DRAG } from '../../model/workbench-content-drag';
import type { WorkbenchFloatDrop } from '../../model/WorkbenchFloatDrop';
import styles from './WorkbenchFloatDropZone.module.css';

interface WorkbenchFloatDropZoneProps {
	readonly float: WorkbenchFloatDrop;
}

/** What `drag` carries that the floating window can take; undefined for anything else. */
function carriedBy(drag: PointerDrag) {
	return WORKBENCH_PANEL_DRAG.read(drag) ?? WORKBENCH_TAB_DRAG.read(drag);
}

/**
 * The place where a drag of a Panel or a whole Tab drops into the Workspace's floating window: the
 * whole of its picture in picture, which this lies over, drawing nothing, while such a drag runs.
 * The window lights up while a release would move what the drag carries there, over it or with Alt
 * held anywhere. A Panel's drag finds the place by its slot while its own Tab's layout carries it.
 */
export function WorkbenchFloatDropZone({ float }: WorkbenchFloatDropZoneProps): React.ReactNode {
	const [element, setElement] = React.useState<HTMLDivElement | null>(null);
	React.useEffect(() => {
		if (element === null) return undefined;
		return registerPointerDropTarget(element, {
			drop: (drag) => {
				const carried = carriedBy(drag);
				const move =
					carried?.inFloatingWindow === false ? carried.move({ kind: 'float' }) : undefined;
				if (move === undefined) float.light(false);
				return move;
			},
			leave: () => {
				float.light(false);
			},
			over: (drag) => {
				const lands = carriedBy(drag)?.inFloatingWindow === false;
				float.light(lands);
				return lands;
			},
			takes: (drag) => carriedBy(drag) !== undefined,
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
