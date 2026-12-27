import type { FloatingFrameTier } from './floating-frame-mode';
import type { FloatingFrameBox, FloatingFrameRegions } from './floatingFrameCover';

/** How far inside what it stands over an open frame first stands, and expanded. */
const OPEN_INSET = 24;
/**
 * How far from the window's left edge the frame first stands where its room starts at the Sidebar:
 * it runs left over the Sidebar's list and leaves free the 48 px rail and 60 px of the list, where
 * the Workspaces' icons and the Agents' states stand.
 */
const FLOATING_FRAME_SIDEBAR_MARGIN = 108;
/** How far from a docked File Bar the frame stands once it has cleared it. */
const FILE_BAR_CLEARANCE = 8;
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
 * The room what opens over the layout by itself opens in: the terminal area, or beside a File Bar
 * among its Areas the largest part of it that the File Bar leaves free, where one has room for a
 * frame.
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
 * Where the open frame first stands, before a move or a resize: 24 px inside its room, which leaves
 * the docked File Bar clear, and from there left over the Sidebar's list but for its first 60 px,
 * where the room starts at the Sidebar.
 */
function firstBox(regions: FloatingFrameRegions): FloatingFrameBox {
	const room = floatingFrameRoom(regions);
	const box = inset(room, OPEN_INSET);
	const besideSidebar = regions.sidebar > 0 && room.left === regions.sidebar;
	if (!besideSidebar || box.left <= FLOATING_FRAME_SIDEBAR_MARGIN) return box;
	return {
		...box,
		left: FLOATING_FRAME_SIDEBAR_MARGIN,
		width: box.width + box.left - FLOATING_FRAME_SIDEBAR_MARGIN,
	};
}

/**
 * The open frame's box. Expanded, it stands 24 px inside the window below the 36px row; otherwise
 * at the box a move or a resize left it at, or before one where it first stands. A window too small
 * for that box shows it smaller, never under 360 × 240 px, and moved the least distance that keeps
 * it inside; what is kept stays, so the window growing again gives the box back.
 */
export function floatingFrameOpenBox(
	regions: FloatingFrameRegions,
	tier: FloatingFrameTier,
	kept: FloatingFrameBox | null,
): FloatingFrameBox {
	const bounds = floatingFrameBounds(regions);
	if (tier === 'full') return inset(bounds, OPEN_INSET);
	const box = kept ?? firstBox(regions);
	const least = openLeast(bounds);
	return floatingFrameWithin(bounds, {
		height: Math.max(least.height, Math.min(box.height, bounds.height)),
		left: box.left,
		top: box.top,
		width: Math.max(least.width, Math.min(box.width, bounds.width)),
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

/** The open frame moved from `origin` by the pointer's travel, inside the window below the 36px row. */
export function moveFloatingFrame(
	regions: FloatingFrameRegions,
	origin: FloatingFrameBox,
	deltaX: number,
	deltaY: number,
): FloatingFrameBox {
	return floatingFrameWithin(floatingFrameBounds(regions), {
		...origin,
		left: origin.left + deltaX,
		top: origin.top + deltaY,
	});
}

/** `box` in whole pixels, as the device keeps the open frame's place and size. */
export function floatingFrameKeptBox(box: FloatingFrameBox): FloatingFrameBox {
	return {
		height: Math.round(box.height),
		left: Math.round(box.left),
		top: Math.round(box.top),
		width: Math.round(box.width),
	};
}

/** How much of two boxes' area they share. */
function sharedArea(first: FloatingFrameBox, second: FloatingFrameBox): number {
	const width =
		Math.min(first.left + first.width, second.left + second.width) -
		Math.max(first.left, second.left);
	const height =
		Math.min(first.top + first.height, second.top + second.height) -
		Math.max(first.top, second.top);
	return width > 0 && height > 0 ? width * height : 0;
}

/**
 * Whether `box` lies mostly under `frame`: more than half of its area. The frame gives way to what
 * the person asks for there, and stays for what it leaves mostly in sight.
 */
export function isMostlyUnderFloatingFrame(
	frame: FloatingFrameBox,
	box: FloatingFrameBox,
): boolean {
	return sharedArea(frame, box) * 2 > box.width * box.height;
}

/**
 * `box`, the open frame as it shows, off the docked File Bar: moved the least distance that clears
 * it, by 8 px, where a part of the window beside the File Bar holds the box, and otherwise made
 * smaller as little as fits the part that keeps the most of it, never under the frame's least size.
 * The same `box` where it is clear already, or where no part beside the File Bar holds a frame.
 */
export function floatingFrameClearOfFileBar(
	regions: FloatingFrameRegions,
	box: FloatingFrameBox,
): FloatingFrameBox {
	const bar = regions.dockedFileBar;
	if (bar === null || sharedArea(bar, box) === 0) return box;
	const bounds = floatingFrameBounds(regions);
	const least = openLeast(bounds);
	const boundsRight = bounds.left + bounds.width;
	const boundsBottom = bounds.top + bounds.height;
	const barRight = bar.left + bar.width + FILE_BAR_CLEARANCE;
	const barBottom = bar.top + bar.height + FILE_BAR_CLEARANCE;
	const parts: readonly FloatingFrameBox[] = [
		{ ...bounds, width: bar.left - FILE_BAR_CLEARANCE - bounds.left },
		{ ...bounds, left: barRight, width: boundsRight - barRight },
		{ ...bounds, height: bar.top - FILE_BAR_CLEARANCE - bounds.top },
		{ ...bounds, height: boundsBottom - barBottom, top: barBottom },
	];
	let best: {
		readonly box: FloatingFrameBox;
		readonly lost: number;
		readonly moved: number;
	} | null = null;
	for (const part of parts) {
		if (part.width < least.width || part.height < least.height) continue;
		const placed = floatingFrameWithin(part, {
			...box,
			height: Math.min(box.height, part.height),
			width: Math.min(box.width, part.width),
		});
		const lost = box.width * box.height - placed.width * placed.height;
		const moved = Math.hypot(placed.left - box.left, placed.top - box.top);
		if (best === null || lost < best.lost || (lost === best.lost && moved < best.moved)) {
			best = { box: placed, lost, moved };
		}
	}
	return best?.box ?? box;
}
