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

/** The terminal area's size and a window's title bar height, in pixels. */
export interface FloatingAreaMeasure extends AreaSize {
	readonly titleBar: number;
}

/** The smallest a window shows or resizes to, in pixels, so its Tab row and a Panel stay usable. */
const MINIMUM_WIDTH = 320;
const MINIMUM_HEIGHT = 200;

/** Where a window opens, as shares of the terminal area: at its right, before the margin it keeps. */
const OPENING_RIGHT = 0.98;
const OPENING_TOP = 0.08;
const OPENING_WIDTH = 0.5;
const OPENING_HEIGHT = 0.6;

/**
 * A place shown in the terminal area: no smaller than a usable window unless the area is, and whole
 * inside it.
 */
export function fittedFloatingAreaPlace(
	place: WorkbenchFloatingAreaPlace,
	area: AreaSize,
): WorkbenchFloatingAreaPlace {
	if (area.width <= 0 || area.height <= 0) return place;
	const width = Math.min(1, Math.max(place.width, MINIMUM_WIDTH / area.width));
	const height = Math.min(1, Math.max(place.height, MINIMUM_HEIGHT / area.height));
	return {
		...place,
		height,
		left: clamp(place.left, 0, 1 - width),
		top: clamp(place.top, 0, 1 - height),
		width,
	};
}

/**
 * Where windows with no kept place open, in order: at the right of the terminal area, half its
 * width and three fifths of its height but no smaller than a usable window. One that would open
 * where another already stands, a `standing` window or one opened before it, opens a title bar's
 * height lower and to the left, again while that spot is taken, still whole inside the area.
 */
export function openingFloatingAreaPlaces(
	ids: readonly string[],
	standing: readonly WorkbenchFloatingAreaPlace[],
	area: FloatingAreaMeasure,
): WorkbenchFloatingAreaPlace[] {
	const taken = standing.map((place) => fittedFloatingAreaPlace(place, area));
	const opened: WorkbenchFloatingAreaPlace[] = [];
	for (const id of ids) {
		const sized = fittedFloatingAreaPlace(
			{ height: OPENING_HEIGHT, id, left: 0, top: OPENING_TOP, width: OPENING_WIDTH },
			area,
		);
		let place = fittedFloatingAreaPlace({ ...sized, left: OPENING_RIGHT - sized.width }, area);
		const steps = area.width > 0 && area.height > 0 ? taken.length : 0;
		for (let tries = 0; tries < steps; tries += 1) {
			if (!taken.some((other) => sameSpot(other, place, area))) break;
			const next = fittedFloatingAreaPlace(
				{
					...place,
					left: place.left - area.titleBar / area.width,
					top: place.top + area.titleBar / area.height,
				},
				area,
			);
			if (next.left === place.left && next.top === place.top) break;
			place = next;
		}
		opened.push(place);
		taken.push(place);
	}
	return opened;
}

/** Whether two windows' top left corners stand within half a title bar of each other. */
function sameSpot(
	one: WorkbenchFloatingAreaPlace,
	other: WorkbenchFloatingAreaPlace,
	area: FloatingAreaMeasure,
): boolean {
	const near = Math.max(1, area.titleBar / 2);
	return (
		Math.abs((one.left - other.left) * area.width) < near &&
		Math.abs((one.top - other.top) * area.height) < near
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
