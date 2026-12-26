import type { FloatingFrameTier } from './floating-frame-mode';
import type { FloatingFrameBox, FloatingFrameRegions } from './floatingFrameCover';

/** How far inside what it stands over an open frame stands before a resize, and expanded. */
const OPEN_INSET = 24;
/**
 * A resize never makes the open frame smaller than this, room for its row and some of what it
 * shows, unless the window below the 36px row is smaller.
 */
const FLOATING_FRAME_MINIMUM_WIDTH = 360;
const FLOATING_FRAME_MINIMUM_HEIGHT = 240;

/** The sides and corners a floating frame is resized by, open or shrunk to picture-in-picture. */
export const FLOATING_FRAME_HANDLES = [
	'top',
	'right',
	'bottom',
	'left',
	'top-left',
	'top-right',
	'bottom-right',
	'bottom-left',
] as const;

export type FloatingFrameHandle = (typeof FLOATING_FRAME_HANDLES)[number];

/**
 * Where a resize left the open frame: how far each of its edges stands inside the same edge of the
 * room it opens in, in whole pixels, below zero where the resize took it past that edge. It keeps
 * them as the window or what lies beneath changes, so the frame grows and shrinks with its room, and
 * only a resize takes it over the Sidebar or the File Bar.
 */
export interface FloatingFrameInsets {
	readonly bottom: number;
	readonly left: number;
	readonly right: number;
	readonly top: number;
}

/**
 * The window below the 36px row, which a floating frame never leaves, open or shrunk: the row drags
 * the Desktop window, and the Sidebar and the File Bar below it may lie under the frame.
 */
export function floatingFrameBounds({ terminal, width }: FloatingFrameRegions): FloatingFrameBox {
	return { height: terminal.height, left: 0, top: terminal.top, width };
}

/** Moves `box`, no larger than `area`, the least distance that puts it inside `area`. */
export function floatingFrameWithin(
	area: FloatingFrameBox,
	box: FloatingFrameBox,
): FloatingFrameBox {
	return {
		...box,
		left: Math.max(area.left, Math.min(box.left, area.left + area.width - box.width)),
		top: Math.max(area.top, Math.min(box.top, area.top + area.height - box.height)),
	};
}

/**
 * The room the open frame opens in: the terminal area, or beside a File Bar among its Areas the
 * largest part of it that the File Bar leaves free, where one has room for a frame.
 */
export function floatingFrameRoom({ fileBar, terminal }: FloatingFrameRegions): FloatingFrameBox {
	if (fileBar === null) return terminal;
	const right = fileBar.left + fileBar.width;
	const bottom = fileBar.top + fileBar.height;
	const parts: readonly FloatingFrameBox[] = [
		{ ...terminal, width: fileBar.left - terminal.left },
		{ ...terminal, left: right, width: terminal.left + terminal.width - right },
		{ ...terminal, height: fileBar.top - terminal.top },
		{ ...terminal, height: terminal.top + terminal.height - bottom, top: bottom },
	];
	let room: FloatingFrameBox | null = null;
	for (const part of parts) {
		const fits =
			part.width >= FLOATING_FRAME_MINIMUM_WIDTH + 2 * OPEN_INSET &&
			part.height >= FLOATING_FRAME_MINIMUM_HEIGHT + 2 * OPEN_INSET;
		if (fits && (room === null || part.width * part.height > room.width * room.height)) room = part;
	}
	return room ?? terminal;
}

function inset(box: FloatingFrameBox, by: number): FloatingFrameBox {
	const width = Math.max(0, box.width - 2 * by);
	const height = Math.max(0, box.height - 2 * by);
	return {
		height,
		left: box.left + (box.width - width) / 2,
		top: box.top + (box.height - height) / 2,
		width,
	};
}

/** The least size of the open frame in `bounds`. */
function openLeast(bounds: FloatingFrameBox): Pick<FloatingFrameBox, 'height' | 'width'> {
	return {
		height: Math.min(FLOATING_FRAME_MINIMUM_HEIGHT, bounds.height),
		width: Math.min(FLOATING_FRAME_MINIMUM_WIDTH, bounds.width),
	};
}

/**
 * The open frame's box. Expanded, it stands 24 px inside the window below the 36px row; otherwise
 * at the insets a resize left it at, no smaller than 360 × 240 px, or before a resize 24 px inside
 * its room, which leaves the Sidebar and the File Bar clear.
 */
export function floatingFrameOpenBox(
	regions: FloatingFrameRegions,
	tier: FloatingFrameTier,
	insets: FloatingFrameInsets | null,
): FloatingFrameBox {
	const bounds = floatingFrameBounds(regions);
	if (tier === 'full') return inset(bounds, OPEN_INSET);
	const room = floatingFrameRoom(regions);
	if (insets === null) return inset(room, OPEN_INSET);
	const least = openLeast(bounds);
	const box = {
		height: Math.max(least.height, room.height - insets.top - insets.bottom),
		left: room.left + insets.left,
		top: room.top + insets.top,
		width: Math.max(least.width, room.width - insets.left - insets.right),
	};
	// A room that has become too small for it moves it over what the resize took it to before anything
	// else.
	const reach = {
		height: room.height - Math.min(0, insets.top) - Math.min(0, insets.bottom),
		left: room.left + Math.min(0, insets.left),
		top: room.top + Math.min(0, insets.top),
		width: room.width - Math.min(0, insets.left) - Math.min(0, insets.right),
	};
	return floatingFrameWithin(bounds, floatingFrameWithin(reach, box));
}

/**
 * `origin` resized by the pointer's travel on one of its sides or corners: the sides that handle
 * grabs follow the pointer and the others stay, inside `area` and no smaller than `least`.
 */
export function resizeFloatingFrameBox(
	area: FloatingFrameBox,
	least: Pick<FloatingFrameBox, 'height' | 'width'>,
	origin: FloatingFrameBox,
	handle: FloatingFrameHandle,
	deltaX: number,
	deltaY: number,
): FloatingFrameBox {
	const sides = handle.split('-');
	let left = origin.left;
	let top = origin.top;
	let right = origin.left + origin.width;
	let bottom = origin.top + origin.height;
	if (sides.includes('left')) {
		left = Math.max(area.left, Math.min(left + deltaX, right - least.width));
	}
	if (sides.includes('right')) {
		right = Math.min(area.left + area.width, Math.max(right + deltaX, left + least.width));
	}
	if (sides.includes('top')) {
		top = Math.max(area.top, Math.min(top + deltaY, bottom - least.height));
	}
	if (sides.includes('bottom')) {
		bottom = Math.min(area.top + area.height, Math.max(bottom + deltaY, top + least.height));
	}
	return { height: bottom - top, left, top, width: right - left };
}

/** The open frame resized from `origin`, inside the window below the 36px row. */
export function resizeFloatingFrame(
	regions: FloatingFrameRegions,
	origin: FloatingFrameBox,
	handle: FloatingFrameHandle,
	deltaX: number,
	deltaY: number,
): FloatingFrameBox {
	const bounds = floatingFrameBounds(regions);
	return resizeFloatingFrameBox(bounds, openLeast(bounds), origin, handle, deltaX, deltaY);
}

/** The insets that keep the open frame where `box` is. */
export function floatingFrameInsets(
	regions: FloatingFrameRegions,
	box: FloatingFrameBox,
): FloatingFrameInsets {
	const room = floatingFrameRoom(regions);
	return {
		bottom: Math.round(room.top + room.height - box.top - box.height),
		left: Math.round(box.left - room.left),
		right: Math.round(room.left + room.width - box.left - box.width),
		top: Math.round(box.top - room.top),
	};
}
