import * as React from 'react';

import { useFloatingFrameDrop } from '../../../../../../../floating-frame';
import type { PointerDragPoint, PointerDropTarget } from '../../../../../../../pointer-drag';
import type { FileOverlayFrameDrop } from '../../../../../file-overlay-contract';
import { useFileOverlayHostReadState } from '../../../contexts/file-overlay-host-store';

/** Where in the row of tabs a drop puts files. */
interface FileTabDropPlace {
	/** How far along the tab list the middle between the two tabs there is. */
	readonly edge: number;
	/** The index of the tab they go before; the number of tabs for the last place. */
	readonly index: number;
}

interface FileOverlayFrameDropState {
	/** How far along the tab list a drop now would open files; null where none would open on the row. */
	readonly edge: number | null;
	/** Whether a drop now would open files elsewhere on the frame, which lights it up. */
	readonly lit: boolean;
}

/**
 * The place in the row under a drag, whose halves of a tab each stand for its near edge, as VS Code's
 * tabs do, and whose free end stands for the last place; null off the row.
 */
function dropPlaceAt({ clientX, element }: PointerDragPoint): FileTabDropPlace | null {
	const list = element.closest('[data-slot="file-tab-row"]')?.querySelector('[role="tablist"]');
	if (!list) return null;
	const { left } = list.getBoundingClientRect();
	let edge = 0;
	let index = 0;
	for (const tab of list.querySelectorAll(':scope > [role="tab"]')) {
		const box = tab.getBoundingClientRect();
		if (clientX < box.left + box.width / 2) return { edge: (edge + box.left - left) / 2, index };
		edge = box.right - left;
		index += 1;
	}
	return { edge, index };
}

/**
 * Lets files, and files dragged in from outside Orchbee, drop on the overlay's frame through `drop`
 * while both exist: between two of its tabs, or elsewhere, and says where a drop now would open them.
 */
export function useFileOverlayFrameDrop(
	drop: FileOverlayFrameDrop | null,
	root: HTMLElement | null,
): FileOverlayFrameDropState {
	const readState = useFileOverlayHostReadState();
	const [edge, setEdge] = React.useState<number | null>(null);
	const target = React.useMemo((): PointerDropTarget | null => {
		if (drop === null) return null;
		return {
			drop: (drag, point) => {
				setEdge(null);
				const place = dropPlaceAt(point);
				const tab = place === null ? undefined : readState().tabs.tabs[place.index];
				drop.open(drag, place === null ? undefined : (tab?.id ?? null));
			},
			leave: () => setEdge(null),
			over: (drag, point) => {
				const accepted = drop.accepts(drag);
				setEdge(accepted ? (dropPlaceAt(point)?.edge ?? null) : null);
				return accepted;
			},
		};
	}, [drop, readState]);
	const accepted = useFloatingFrameDrop(target, root);
	return { edge, lit: accepted && edge === null };
}
