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
 * window below the 36px row, in whole pixels. It keeps them as the window or what lies beneath
 * changes, so the frame grows and shrinks with the window.
 */
export interface FloatingFrameInsets {
	readonly bottom: number;
	readonly left: number;
	readonly right: number;
	readonly top: number;
}

/** The window below the 36px row, which an open frame never leaves. */
function floatingFrameBounds({ terminal, width }: FloatingFrameRegions): FloatingFrameBox {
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
 * the terminal area, which leaves the Sidebar and a File Bar at the layout's end clear.
 */
export function floatingFrameOpenBox(
	regions: FloatingFrameRegions,
	tier: FloatingFrameTier,
	insets: FloatingFrameInsets | null,
): FloatingFrameBox {
	const bounds = floatingFrameBounds(regions);
	if (tier === 'full') return inset(bounds, OPEN_INSET);
	if (insets === null) return inset(regions.terminal, OPEN_INSET);
	const least = openLeast(bounds);
	return floatingFrameWithin(bounds, {
		height: Math.max(least.height, bounds.height - insets.top - insets.bottom),
		left: bounds.left + insets.left,
		top: bounds.top + insets.top,
		width: Math.max(least.width, bounds.width - insets.left - insets.right),
	});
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
	const bounds = floatingFrameBounds(regions);
	const gap = (distance: number): number => Math.max(0, Math.round(distance));
	return {
		bottom: gap(bounds.top + bounds.height - box.top - box.height),
		left: gap(box.left - bounds.left),
		right: gap(bounds.left + bounds.width - box.left - box.width),
		top: gap(box.top - bounds.top),
	};
}
