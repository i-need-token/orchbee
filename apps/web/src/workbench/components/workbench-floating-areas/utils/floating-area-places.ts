import type { WorkbenchFloatingAreaPlace } from '../../../../workbench-layout-storage';

/** The edges a resize handle moves: one side, or the two sides that meet at a corner. */
export interface FloatingAreaEdges {
	readonly bottom?: true;
	readonly left?: true;
	readonly right?: true;
	readonly top?: true;
}

interface AreaSize {
	readonly height: number;
	readonly width: number;
}

/** The smallest a window resizes to, in pixels, so its Tab row and a Panel stay usable. */
const MINIMUM_WIDTH = 320;
const MINIMUM_HEIGHT = 200;

/**
 * Where a window with no kept place opens: at the right of the terminal area, half its width and
 * three fifths of its height, each later one a little lower and to the left.
 */
export function defaultFloatingAreaPlace(id: string, index: number): WorkbenchFloatingAreaPlace {
	const step = (index % 5) * 0.03;
	return { height: 0.6, id, left: 0.48 - step, top: 0.08 + step, width: 0.5 };
}

/** Where each of a Workspace's floating windows opens while it has no kept place. */
export function defaultFloatingAreaPlaces(
	areas: readonly { readonly terminalContextId: string }[],
): readonly WorkbenchFloatingAreaPlace[] {
	return areas.map(({ terminalContextId }, index) =>
		defaultFloatingAreaPlace(terminalContextId, index),
	);
}

/** A place moved by a pointer's travel, kept whole inside the terminal area. */
export function movedFloatingAreaPlace(
	place: WorkbenchFloatingAreaPlace,
	deltaX: number,
	deltaY: number,
	area: AreaSize,
): WorkbenchFloatingAreaPlace {
	const left = clamp(place.left + deltaX / area.width, 0, 1 - place.width);
	const top = clamp(place.top + deltaY / area.height, 0, 1 - place.height);
	return { ...place, left, top };
}

/**
 * A place whose `edges` a pointer's travel moved, inside the terminal area and no smaller than a
 * usable window; the opposite edges stay where they stood.
 */
export function resizedFloatingAreaPlace(
	place: WorkbenchFloatingAreaPlace,
	edges: FloatingAreaEdges,
	deltaX: number,
	deltaY: number,
	area: AreaSize,
): WorkbenchFloatingAreaPlace {
	const minimumWidth = Math.min(1, MINIMUM_WIDTH / area.width);
	const minimumHeight = Math.min(1, MINIMUM_HEIGHT / area.height);
	let { height, left, top, width } = place;
	if (edges.right === true) {
		width = clamp(width + deltaX / area.width, minimumWidth, 1 - left);
	} else if (edges.left === true) {
		const right = left + width;
		left = clamp(left + deltaX / area.width, 0, right - minimumWidth);
		width = right - left;
	}
	if (edges.bottom === true) {
		height = clamp(height + deltaY / area.height, minimumHeight, 1 - top);
	} else if (edges.top === true) {
		const bottom = top + height;
		top = clamp(top + deltaY / area.height, 0, bottom - minimumHeight);
		height = bottom - top;
	}
	return { ...place, height, left, top, width };
}

function clamp(value: number, minimum: number, maximum: number): number {
	return Math.min(Math.max(value, minimum), Math.max(minimum, maximum));
}
