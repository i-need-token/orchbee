import type { FloatingFrameBox, FloatingFrameRegions } from './floatingFrameCover';

/** Picture-in-picture's width over its height. */
const PIP_RATIO = 16 / 10;
/** Its share of the terminal area's width, between the widths it reads well at. */
const PIP_SHARE = 0.4;
const PIP_NARROWEST = 320;
const PIP_WIDEST = 520;
/** The largest share of a short terminal area's height it takes. */
const PIP_HEIGHT_SHARE = 0.5;
/**
 * A terminal area too small for that still leaves it this much, and a resize never makes it smaller,
 * unless the terminal area is smaller.
 */
export const FLOATING_FRAME_PIP_MINIMUM_WIDTH = 200;
export const FLOATING_FRAME_PIP_MINIMUM_HEIGHT = 120;
/** How far inside the terminal area's bottom-right corner picture-in-picture first appears. */
const PIP_INSET = 24;

/** The corners of the terminal area, one of which picture-in-picture keeps to. */
export const FLOATING_FRAME_PIP_CORNERS = [
	'bottom-left',
	'bottom-right',
	'top-left',
	'top-right',
] as const;

/**
 * Where a drag left picture-in-picture: the corner of the terminal area nearest to it, and how far
 * its edges lie from that corner's two edges, in whole pixels. It keeps to that corner as the
 * terminal area changes, which moves it back inside where it no longer fits.
 */
export interface FloatingFramePipPosition {
	readonly corner: (typeof FLOATING_FRAME_PIP_CORNERS)[number];
	/** From the corner's side of the terminal area to picture-in-picture's nearer side. */
	readonly x: number;
	/** From the terminal area's top, or its bottom, to picture-in-picture's nearer edge. */
	readonly y: number;
}

/**
 * The size a resize left picture-in-picture at, in whole pixels, which a smaller terminal area cuts
 * down.
 */
export interface FloatingFramePipSize {
	readonly height: number;
	readonly width: number;
}

/** The sides and corners picture-in-picture is resized by. */
export const FLOATING_FRAME_PIP_HANDLES = [
	'top',
	'right',
	'bottom',
	'left',
	'top-left',
	'top-right',
	'bottom-right',
	'bottom-left',
] as const;

export type FloatingFramePipHandle = (typeof FLOATING_FRAME_PIP_HANDLES)[number];

function nearestCorner(fromLeft: boolean, fromTop: boolean): FloatingFramePipPosition['corner'] {
	if (fromTop) return fromLeft ? 'top-left' : 'top-right';
	return fromLeft ? 'bottom-left' : 'bottom-right';
}

/** Moves `box`, no larger than `area`, the least distance that puts it inside `area`. */
function within(area: FloatingFrameBox, box: FloatingFrameBox): FloatingFrameBox {
	return {
		...box,
		left: Math.max(area.left, Math.min(box.left, area.left + area.width - box.width)),
		top: Math.max(area.top, Math.min(box.top, area.top + area.height - box.height)),
	};
}

/**
 * Picture-in-picture's size, in whole pixels: 16:10 and 40% of the terminal area's width, from 320 to
 * 520 px. It leaves 24 px of a narrow terminal area free on both sides and half of a short one's
 * height, down to 200 × 120 px and then the terminal area itself.
 */
function pipSize(terminal: FloatingFrameBox): Pick<FloatingFrameBox, 'height' | 'width'> {
	const widest = Math.min(
		terminal.width,
		Math.max(FLOATING_FRAME_PIP_MINIMUM_WIDTH, terminal.width - 2 * PIP_INSET),
	);
	const tallest = Math.min(
		terminal.height,
		Math.max(FLOATING_FRAME_PIP_MINIMUM_HEIGHT, terminal.height * PIP_HEIGHT_SHARE),
	);
	const width = Math.min(
		Math.max(PIP_NARROWEST, Math.min(PIP_WIDEST, terminal.width * PIP_SHARE)),
		widest,
		tallest * PIP_RATIO,
	);
	return {
		height: Math.floor(Math.min(width / PIP_RATIO, tallest)),
		width: Math.floor(width),
	};
}

/** The smallest size a resize leaves picture-in-picture at in `area`. */
function smallest(area: FloatingFrameBox): FloatingFramePipSize {
	return {
		height: Math.min(FLOATING_FRAME_PIP_MINIMUM_HEIGHT, area.height),
		width: Math.min(FLOATING_FRAME_PIP_MINIMUM_WIDTH, area.width),
	};
}

/**
 * Picture-in-picture's box: where its position puts it, or before a drag has moved it at the terminal
 * area's bottom-right corner, 24 px inside. It stays inside the terminal area, at the size a resize
 * left it, or before one at the size the terminal area decides.
 */
export function floatingFramePipBox(
	regions: FloatingFrameRegions,
	position: FloatingFramePipPosition | null,
	size: FloatingFramePipSize | null,
): FloatingFrameBox {
	const area = regions.terminal;
	const least = smallest(area);
	const chosen = size ?? pipSize(area);
	const height = Math.min(Math.max(chosen.height, least.height), area.height);
	const width = Math.min(Math.max(chosen.width, least.width), area.width);
	if (position === null) {
		return within(area, {
			height,
			left: area.left + area.width - PIP_INSET - width,
			top: area.top + area.height - PIP_INSET - height,
			width,
		});
	}
	const fromLeft = position.corner === 'bottom-left' || position.corner === 'top-left';
	const fromTop = position.corner === 'top-left' || position.corner === 'top-right';
	return within(area, {
		height,
		left: fromLeft ? area.left + position.x : area.left + area.width - position.x - width,
		top: fromTop ? area.top + position.y : area.top + area.height - position.y - height,
		width,
	});
}

/**
 * Picture-in-picture moved from `origin` by the pointer's travel, kept inside the terminal area.
 */
export function moveFloatingFramePip(
	regions: FloatingFrameRegions,
	origin: FloatingFrameBox,
	deltaX: number,
	deltaY: number,
): FloatingFrameBox {
	return within(regions.terminal, {
		...origin,
		left: origin.left + deltaX,
		top: origin.top + deltaY,
	});
}

/**
 * Picture-in-picture resized from `origin` by the pointer's travel on one of its sides or corners: the
 * sides that handle grabs follow the pointer, the others stay, and it stays inside the terminal
 * area, no smaller than 200 × 120 px.
 */
export function resizeFloatingFramePip(
	regions: FloatingFrameRegions,
	origin: FloatingFrameBox,
	handle: FloatingFramePipHandle,
	deltaX: number,
	deltaY: number,
): FloatingFrameBox {
	const area = regions.terminal;
	const least = smallest(area);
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

/** The size that keeps picture-in-picture as large as `box`, in whole pixels. */
export function floatingFramePipSize(box: FloatingFrameBox): FloatingFramePipSize {
	return { height: Math.round(box.height), width: Math.round(box.width) };
}

/** The position that puts picture-in-picture where `box` is, kept from the corner nearest its center. */
export function floatingFramePipPosition(
	regions: FloatingFrameRegions,
	box: FloatingFrameBox,
): FloatingFramePipPosition {
	const area = regions.terminal;
	const fromLeft = box.left + box.width / 2 <= area.left + area.width / 2;
	const fromTop = box.top + box.height / 2 <= area.top + area.height / 2;
	const x = fromLeft ? box.left - area.left : area.left + area.width - box.left - box.width;
	const y = fromTop ? box.top - area.top : area.top + area.height - box.top - box.height;
	return {
		corner: nearestCorner(fromLeft, fromTop),
		x: Math.max(0, Math.round(x)),
		y: Math.max(0, Math.round(y)),
	};
}
