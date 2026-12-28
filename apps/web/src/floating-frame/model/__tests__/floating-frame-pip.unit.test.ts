import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { FLOATING_FRAME_HANDLES, type FloatingFrameHandle } from '../floating-frame-box';
import type { FloatingFrameBox, FloatingFrameRegions } from '../floating-frame-regions';
import {
	FLOATING_FRAME_PIP_CORNERS,
	floatingFramePipBox,
	floatingFramePipPosition,
	floatingFramePipSize,
	moveFloatingFramePip,
	resizeFloatingFramePip,
	type FloatingFramePipPosition,
	type FloatingFramePipSize,
} from '../floating-frame-pip';

/** A window laid out as the Workbench lays it: Sidebar, terminal area, File Bar, below the row. */
const regionsArbitrary = fc
	.record({
		fileBar: fc.integer({ max: 900, min: 0 }),
		height: fc.integer({ max: 2000, min: 1 }),
		row: fc.integer({ max: 80, min: 0 }),
		sidebar: fc.integer({ max: 600, min: 0 }),
		terminal: fc.integer({ max: 3000, min: 1 }),
	})
	.map(
		({ fileBar, height, row, sidebar, terminal }): FloatingFrameRegions => ({
			dockedFileBar: null,
			fileBar: null,
			sidebar,
			terminal: { height, left: sidebar, top: row, width: terminal },
			width: sidebar + terminal + fileBar,
		}),
	);

const positionArbitrary: fc.Arbitrary<FloatingFramePipPosition | null> = fc.option(
	fc.record({
		corner: fc.constantFrom(...FLOATING_FRAME_PIP_CORNERS),
		within: fc.constantFrom('terminal', 'window'),
		x: fc.integer({ max: 5000, min: 0 }),
		y: fc.integer({ max: 5000, min: 0 }),
	}),
	{ nil: null },
);

const sizeArbitrary: fc.Arbitrary<FloatingFramePipSize | null> = fc.option(
	fc.record({
		height: fc.integer({ max: 5000, min: 1 }),
		width: fc.integer({ max: 5000, min: 1 }),
	}),
	{ nil: null },
);

const deltaArbitrary = fc.integer({ max: 10_000, min: -10_000 });

type Side = 'bottom' | 'left' | 'right' | 'top';

/** The sides each handle holds, which follow the pointer. */
const HELD_SIDES: Record<FloatingFrameHandle, readonly Side[]> = {
	bottom: ['bottom'],
	'bottom-left': ['bottom', 'left'],
	'bottom-right': ['bottom', 'right'],
	left: ['left'],
	right: ['right'],
	top: ['top'],
	'top-left': ['top', 'left'],
	'top-right': ['top', 'right'],
};

function sideOf(box: FloatingFrameBox, side: Side): number {
	if (side === 'left') return box.left;
	if (side === 'right') return box.left + box.width;
	if (side === 'top') return box.top;
	return box.top + box.height;
}

/** Whether `box` lies inside `area`. */
function inside(area: FloatingFrameBox, box: FloatingFrameBox): boolean {
	return (
		box.left >= area.left &&
		box.top >= area.top &&
		box.left + box.width <= area.left + area.width + 1e-9 &&
		box.top + box.height <= area.top + area.height + 1e-9
	);
}

/** The window below its top row, which drags the Desktop window: the Sidebar and File Bar included. */
function belowTopRow({ terminal, width }: FloatingFrameRegions): FloatingFrameBox {
	return { height: terminal.height, left: 0, top: terminal.top, width };
}

const WIDE: FloatingFrameRegions = {
	dockedFileBar: null,
	fileBar: null,
	sidebar: 300,
	terminal: { height: 864, left: 300, top: 36, width: 1000 },
	width: 1600,
};

describe('picture-in-picture geometry', () => {
	it('stays inside the room its position names, and never over the top row', () => {
		fc.assert(
			fc.property(regionsArbitrary, positionArbitrary, sizeArbitrary, (regions, position, size) => {
				const box = floatingFramePipBox(regions, position, size);
				const room = position?.within === 'window' ? belowTopRow(regions) : regions.terminal;
				expect(inside(room, box)).toBe(true);
				expect(box.top).toBeGreaterThanOrEqual(regions.terminal.top);
			}),
		);
	});

	it('lets a drag take it anywhere below the top row, the sidebars included, at its size', () => {
		fc.assert(
			fc.property(
				regionsArbitrary,
				positionArbitrary,
				sizeArbitrary,
				deltaArbitrary,
				deltaArbitrary,
				(regions, position, size, deltaX, deltaY) => {
					const origin = floatingFramePipBox(regions, position, size);
					const moved = moveFloatingFramePip(regions, origin, deltaX, deltaY);
					expect(inside(belowTopRow(regions), moved)).toBe(true);
					expect(moved.width).toBe(origin.width);
					expect(moved.height).toBe(origin.height);
				},
			),
		);
		const origin = floatingFramePipBox(WIDE, null, null);
		expect(moveFloatingFramePip(WIDE, origin, -5000, -5000)).toMatchObject({
			left: 0,
			top: WIDE.terminal.top,
		});
		expect(moveFloatingFramePip(WIDE, origin, 5000, 5000)).toMatchObject({
			left: WIDE.width - origin.width,
			top: WIDE.terminal.top + WIDE.terminal.height - origin.height,
		});
	});

	it('puts picture-in-picture back where a drag left it, within half a pixel', () => {
		fc.assert(
			fc.property(regionsArbitrary, deltaArbitrary, deltaArbitrary, (regions, deltaX, deltaY) => {
				const left = moveFloatingFramePip(
					regions,
					floatingFramePipBox(regions, null, null),
					deltaX,
					deltaY,
				);
				const restored = floatingFramePipBox(
					regions,
					floatingFramePipPosition(regions, left),
					null,
				);
				expect(Math.abs(restored.left - left.left)).toBeLessThanOrEqual(0.5);
				expect(Math.abs(restored.top - left.top)).toBeLessThanOrEqual(0.5);
			}),
		);
	});

	it('keeps to the nearest corner of the terminal area while it lies inside it', () => {
		const first = floatingFramePipBox(WIDE, null, null);
		const { terminal: wide } = WIDE;
		const moved = { ...first, left: wide.left + 40, top: wide.top + 30 };
		const position = floatingFramePipPosition(WIDE, moved);
		expect(position).toEqual({ corner: 'top-left', within: 'terminal', x: 40, y: 30 });

		const nearBottomRight = floatingFramePipPosition(WIDE, {
			...first,
			left: wide.left + wide.width - first.width - 24,
			top: wide.top + wide.height - first.height - 20,
		});
		expect(nearBottomRight).toEqual({ corner: 'bottom-right', within: 'terminal', x: 24, y: 20 });
		// The Sidebar closes and the File Bar takes more: the terminal area's corners move, and it follows.
		const narrower: FloatingFrameRegions = {
			dockedFileBar: null,
			fileBar: null,
			sidebar: 0,
			terminal: { height: 600, left: 0, top: 36, width: 900 },
			width: 1200,
		};
		const box = floatingFramePipBox(narrower, nearBottomRight, null);
		const { terminal } = narrower;
		expect(terminal.left + terminal.width - box.left - box.width).toBe(nearBottomRight.x);
		expect(terminal.top + terminal.height - box.top - box.height).toBe(nearBottomRight.y);
		expect(floatingFramePipBox(narrower, position, null)).toMatchObject({ left: 40, top: 66 });
	});

	it('keeps to the window where a drag took it over a sidebar', () => {
		const first = floatingFramePipBox(WIDE, null, null);
		const overSidebar = moveFloatingFramePip(WIDE, first, -5000, 5000);
		const position = floatingFramePipPosition(
			WIDE,
			moveFloatingFramePip(WIDE, overSidebar, 16, -12),
		);
		expect(position).toEqual({ corner: 'bottom-left', within: 'window', x: 16, y: 12 });
		// A wider Sidebar moves the terminal area, not what stands over the Sidebar.
		const widerSidebar: FloatingFrameRegions = {
			dockedFileBar: null,
			fileBar: null,
			sidebar: 400,
			terminal: { height: 864, left: 400, top: 36, width: 900 },
			width: 1600,
		};
		expect(floatingFramePipBox(widerSidebar, position, floatingFramePipSize(first))).toEqual({
			...first,
			left: 16,
			top: 36 + 864 - 12 - first.height,
		});
	});

	it('keeps a resize below the top row, moving only the sides it holds', () => {
		fc.assert(
			fc.property(
				regionsArbitrary,
				positionArbitrary,
				sizeArbitrary,
				fc.constantFrom(...FLOATING_FRAME_HANDLES),
				deltaArbitrary,
				deltaArbitrary,
				(regions, position, size, handle, deltaX, deltaY) => {
					const origin = floatingFramePipBox(regions, position, size);
					const resized = resizeFloatingFramePip(regions, origin, handle, deltaX, deltaY);
					expect(inside(belowTopRow(regions), resized)).toBe(true);
					// Never below 200 × 120 px, unless it was smaller already or the window is.
					expect(resized.width).toBeGreaterThanOrEqual(Math.min(200, origin.width, regions.width));
					expect(resized.height).toBeGreaterThanOrEqual(
						Math.min(120, origin.height, regions.terminal.height),
					);
					const kept = (['bottom', 'left', 'right', 'top'] as const).filter(
						(side) => !HELD_SIDES[handle].includes(side),
					);
					expect(kept.map((side) => sideOf(resized, side))).toEqual(
						kept.map((side) => sideOf(origin, side)),
					);
				},
			),
		);
		const origin = floatingFramePipBox(WIDE, null, null);
		expect(resizeFloatingFramePip(WIDE, origin, 'top-left', -40, -30)).toEqual({
			height: origin.height + 30,
			left: origin.left - 40,
			top: origin.top - 30,
			width: origin.width + 40,
		});
		expect(resizeFloatingFramePip(WIDE, origin, 'left', -5000, 0)).toMatchObject({ left: 0 });
		expect(resizeFloatingFramePip(WIDE, origin, 'bottom-right', -5000, -5000)).toMatchObject({
			height: 120,
			width: 200,
		});
	});

	it('puts picture-in-picture back where and as large as a resize left it', () => {
		fc.assert(
			fc.property(
				regionsArbitrary,
				positionArbitrary,
				sizeArbitrary,
				fc.constantFrom(...FLOATING_FRAME_HANDLES),
				deltaArbitrary,
				deltaArbitrary,
				(regions, position, size, handle, deltaX, deltaY) => {
					const origin = floatingFramePipBox(regions, position, size);
					const left = resizeFloatingFramePip(regions, origin, handle, deltaX, deltaY);
					const restored = floatingFramePipBox(
						regions,
						floatingFramePipPosition(regions, left),
						floatingFramePipSize(left),
					);
					expect(restored).toEqual(left);
				},
			),
		);
	});
});
