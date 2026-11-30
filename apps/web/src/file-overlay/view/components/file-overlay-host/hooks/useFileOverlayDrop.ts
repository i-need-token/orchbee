import * as React from 'react';

import { registerPointerDropTarget, type PointerDropTarget } from '../../../../../pointer-drag';

/**
 * Lets drags drop on a part of the overlay through `target` while both exist, and says whether a
 * drag over it would drop there now, which lights it up.
 */
export function useFileOverlayDrop(
	target: PointerDropTarget | null,
	element: HTMLElement | null,
): boolean {
	const [dropTarget, setDropTarget] = React.useState(false);
	React.useEffect(() => {
		if (target === null || element === null) return undefined;
		return registerPointerDropTarget(element, {
			drop: (drag, point) => {
				setDropTarget(false);
				target.drop(drag, point);
			},
			leave: (drag) => {
				setDropTarget(false);
				target.leave(drag);
			},
			over: (drag, point) => {
				const accepted = target.over(drag, point);
				setDropTarget(accepted !== false);
				return accepted;
			},
		});
	}, [element, target]);
	return dropTarget;
}
