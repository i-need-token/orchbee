import {
	floatingFrameWithin,
	resizeFloatingFrameBox,
	type FloatingFrameHandle,
} from './floating-frame-box';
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
/** How far inside the terminal area's right side picture-in-picture first appears. */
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

/**
 * Where picture-in-picture shows until a drag moves it: at the top right, so that the foot of a
 * terminal beneath it, where an Agent writes and is written to, stays in sight, 12 px below a Panel's
 * title bar, whose buttons stay in reach.
 */
const PIP_FIRST_POSITION: FloatingFramePipPosition = { corner: 'top-right', x: PIP_INSET, y: 44 };

/** Where it shows instead over what one reads from its top, as a file or a web page: at the bottom right. */
export const FLOATING_FRAME_PIP_LOWER_POSITION: FloatingFramePipPosition = {
	corner: 'bottom-right',
	x: PIP_INSET,
	y: PIP_INSET,
};

/** Where picture-in-picture stands in a corner that it goes to by itself: clear of the bars at the top. */
function restIn(corner: FloatingFramePipPosition['corner']): FloatingFramePipPosition {
	const fromTop = corner === 'top-left' || corner === 'top-right';
	return {
		corner,
		x: PIP_INSET,
		y: (fromTop ? PIP_FIRST_POSITION : FLOATING_FRAME_PIP_LOWER_POSITION).y,
	};
}

function nearestCorner(fromLeft: boolean, fromTop: boolean): FloatingFramePipPosition['corner'] {
	if (fromTop) return fromLeft ? 'top-left' : 'top-right';
	return fromLeft ? 'bottom-left' : 'bottom-right';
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
 * area's top right. It stays inside the terminal area, at the size a resize left it, or before one at
 * the size the terminal area decides.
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
	const { corner, x, y } = position ?? PIP_FIRST_POSITION;
	const fromLeft = corner === 'bottom-left' || corner === 'top-left';
	const fromTop = corner === 'top-left' || corner === 'top-right';
	return floatingFrameWithin(area, {
		height,
		left: fromLeft ? area.left + x : area.left + area.width - x - width,
		top: fromTop ? area.top + y : area.top + area.height - y - height,
		width,
	});
}

/** How large the place that offers itself to a drag is, of picture-in-picture's own size. */
const PIP_OFFER_SHARE = 0.5;

/**
 * Where a drag finds the closed frame: a smaller box in picture-in-picture's, in the corner that one
 * keeps to, so that it hides less of what else the drag could reach.
 */
export function floatingFramePipOfferBox(
	pipBox: FloatingFrameBox,
	position: FloatingFramePipPosition | null,
): FloatingFrameBox {
	const { corner } = position ?? PIP_FIRST_POSITION;
	const height = Math.round(pipBox.height * PIP_OFFER_SHARE);
	const width = Math.round(pipBox.width * PIP_OFFER_SHARE);
	const fromLeft = corner === 'bottom-left' || corner === 'top-left';
	const fromTop = corner === 'top-left' || corner === 'top-right';
	return {
		height,
		left: fromLeft ? pipBox.left : pipBox.left + pipBox.width - width,
		top: fromTop ? pipBox.top : pipBox.top + pipBox.height - height,
		width,
	};
}

/**
 * Where picture-in-picture goes to make room for something under it, of which `shareLeft` says how
 * much each box leaves: into the first of `corners` that leaves it whole, else the first that leaves
 * some, at its own size, or where that is too large for any corner at the one the terminal area
 * decides. Null where no corner leaves any.
 */
export function floatingFramePipAside(
	regions: FloatingFrameRegions,
	size: FloatingFramePipSize | null,
	corners: readonly FloatingFramePipPosition['corner'][],
	shareLeft: (box: FloatingFrameBox) => number,
): { readonly box: FloatingFrameBox; readonly position: FloatingFramePipPosition } | null {
	for (const each of size === null ? [null] : [size, null]) {
		const places = corners.map((corner) => {
			const position = restIn(corner);
			const box = floatingFramePipBox(regions, position, each);
			return { box, position, share: shareLeft(box) };
		});
		const found = places.find(({ share }) => share === 1) ?? places.find(({ share }) => share > 0);
		if (found !== undefined) return { box: found.box, position: found.position };
	}
	return null;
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
	return floatingFrameWithin(regions.terminal, {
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
	handle: FloatingFrameHandle,
	deltaX: number,
	deltaY: number,
): FloatingFrameBox {
	const area = regions.terminal;
	return resizeFloatingFrameBox(area, smallest(area), origin, handle, deltaX, deltaY);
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
