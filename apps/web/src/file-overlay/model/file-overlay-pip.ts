import type { FileOverlayBox, FileOverlayRegions } from './fileOverlayCover';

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
 * unless the window is smaller.
 */
export const FILE_OVERLAY_PIP_MINIMUM_WIDTH = 200;
export const FILE_OVERLAY_PIP_MINIMUM_HEIGHT = 120;
/** How far inside the terminal area's bottom-right corner picture-in-picture first appears. */
const PIP_INSET = 24;

/** The corners of the window below the 36px row, one of which picture-in-picture keeps to. */
export const FILE_OVERLAY_PIP_CORNERS = [
	'bottom-left',
	'bottom-right',
	'top-left',
	'top-right',
] as const;

/**
 * Where a drag left picture-in-picture: the corner of the window below the 36px row nearest to it,
 * and how far its edges lie from that corner's two edges, in whole pixels. It keeps to that corner
 * as the window changes.
 */
export interface FileOverlayPipPosition {
	readonly corner: (typeof FILE_OVERLAY_PIP_CORNERS)[number];
	/** From the corner's side of the window to picture-in-picture's nearer side. */
	readonly x: number;
	/** From the 36px row's bottom, or the window's bottom, to picture-in-picture's nearer edge. */
	readonly y: number;
}

/** The size a resize left picture-in-picture at, in whole pixels, which a smaller window cuts down. */
export interface FileOverlayPipSize {
	readonly height: number;
	readonly width: number;
}

/** The sides and corners picture-in-picture is resized by. */
export const FILE_OVERLAY_PIP_HANDLES = [
	'top',
	'right',
	'bottom',
	'left',
	'top-left',
	'top-right',
	'bottom-right',
	'bottom-left',
] as const;

export type FileOverlayPipHandle = (typeof FILE_OVERLAY_PIP_HANDLES)[number];

function nearestCorner(fromLeft: boolean, fromTop: boolean): FileOverlayPipPosition['corner'] {
	if (fromTop) return fromLeft ? 'top-left' : 'top-right';
	return fromLeft ? 'bottom-left' : 'bottom-right';
}

/** The window below the 36px row: where picture-in-picture may go. */
function pipArea({ terminal, width }: FileOverlayRegions): FileOverlayBox {
	return { height: terminal.height, left: 0, top: terminal.top, width };
}

/** Moves `box`, no larger than `area`, the least distance that puts it inside `area`. */
function within(area: FileOverlayBox, box: FileOverlayBox): FileOverlayBox {
	return {
		...box,
		left: Math.max(area.left, Math.min(box.left, area.left + area.width - box.width)),
		top: Math.max(area.top, Math.min(box.top, area.top + area.height - box.height)),
	};
}

/**
 * Picture-in-picture's size, in whole pixels: 16:10 and 40% of the terminal area's width, from 320 to
 * 520 px. It leaves 24 px of a narrow terminal area free on both sides and half of a short one's
 * height, down to 200 × 120 px and then the window below the 36px row itself.
 */
function pipSize(
	{ terminal }: FileOverlayRegions,
	area: FileOverlayBox,
): Pick<FileOverlayBox, 'height' | 'width'> {
	const widest = Math.min(
		area.width,
		Math.max(FILE_OVERLAY_PIP_MINIMUM_WIDTH, terminal.width - 2 * PIP_INSET),
	);
	const tallest = Math.min(
		area.height,
		Math.max(FILE_OVERLAY_PIP_MINIMUM_HEIGHT, terminal.height * PIP_HEIGHT_SHARE),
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
function smallest(area: FileOverlayBox): FileOverlayPipSize {
	return {
		height: Math.min(FILE_OVERLAY_PIP_MINIMUM_HEIGHT, area.height),
		width: Math.min(FILE_OVERLAY_PIP_MINIMUM_WIDTH, area.width),
	};
}

/**
 * Picture-in-picture's box: where its position puts it, or before a drag has moved it at the terminal
 * area's bottom-right corner, 24 px inside. It stays inside the window below the 36px row, at the size
 * a resize left it, or before one at the size the window decides.
 */
export function fileOverlayPipBox(
	regions: FileOverlayRegions,
	position: FileOverlayPipPosition | null,
	size: FileOverlayPipSize | null,
): FileOverlayBox {
	const area = pipArea(regions);
	const { terminal } = regions;
	const least = smallest(area);
	const chosen = size ?? pipSize(regions, area);
	const height = Math.min(Math.max(chosen.height, least.height), area.height);
	const width = Math.min(Math.max(chosen.width, least.width), area.width);
	if (position === null) {
		return within(area, {
			height,
			left: terminal.left + terminal.width - PIP_INSET - width,
			top: terminal.top + terminal.height - PIP_INSET - height,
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

/** Picture-in-picture moved from `origin` by the pointer's travel, kept inside the window below the 36px row. */
export function moveFileOverlayPip(
	regions: FileOverlayRegions,
	origin: FileOverlayBox,
	deltaX: number,
	deltaY: number,
): FileOverlayBox {
	return within(pipArea(regions), {
		...origin,
		left: origin.left + deltaX,
		top: origin.top + deltaY,
	});
}

/**
 * Picture-in-picture resized from `origin` by the pointer's travel on one of its sides or corners: the
 * sides that handle grabs follow the pointer, the others stay, and it stays inside the window below
 * the 36px row, no smaller than 200 × 120 px.
 */
export function resizeFileOverlayPip(
	regions: FileOverlayRegions,
	origin: FileOverlayBox,
	handle: FileOverlayPipHandle,
	deltaX: number,
	deltaY: number,
): FileOverlayBox {
	const area = pipArea(regions);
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
export function fileOverlayPipSize(box: FileOverlayBox): FileOverlayPipSize {
	return { height: Math.round(box.height), width: Math.round(box.width) };
}

/** The position that puts picture-in-picture where `box` is, kept from the corner nearest its center. */
export function fileOverlayPipPosition(
	regions: FileOverlayRegions,
	box: FileOverlayBox,
): FileOverlayPipPosition {
	const area = pipArea(regions);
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
