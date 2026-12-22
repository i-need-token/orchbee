import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { FLOATING_FRAME_HANDLES, type FloatingFrameHandle } from '../floating-frame-box';
import type { FloatingFrameBox, FloatingFrameRegions } from '../floatingFrameCover';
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
			fileBar: null,
			sidebar,
			terminal: { height, left: sidebar, top: row, width: terminal },
			width: sidebar + terminal + fileBar,
		}),
	);

const positionArbitrary: fc.Arbitrary<FloatingFramePipPosition | null> = fc.option(
	fc.record({
		corner: fc.constantFrom(...FLOATING_FRAME_PIP_CORNERS),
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

/** Whether `box` lies inside the terminal area. */
function insideTerminalArea({ terminal }: FloatingFrameRegions, box: FloatingFrameBox): boolean {
	return (
		box.left >= terminal.left &&
		box.top >= terminal.top &&
		box.left + box.width <= terminal.left + terminal.width + 1e-9 &&
		box.top + box.height <= terminal.top + terminal.height + 1e-9
	);
}

const WIDE: FloatingFrameRegions = {
	fileBar: null,
	sidebar: 300,
	terminal: { height: 864, left: 300, top: 36, width: 1000 },
	width: 1600,
};

describe('picture-in-picture geometry', () => {
	it('stays inside the terminal area', () => {
		fc.assert(
			fc.property(regionsArbitrary, positionArbitrary, sizeArbitrary, (regions, position, size) => {
				expect(insideTerminalArea(regions, floatingFramePipBox(regions, position, size))).toBe(
					true,
				);
			}),
		);
	});

	it('keeps a drag inside the terminal area', () => {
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
					expect(insideTerminalArea(regions, moved)).toBe(true);
					expect(moved.width).toBe(origin.width);
					expect(moved.height).toBe(origin.height);
				},
			),
		);
		const origin = floatingFramePipBox(WIDE, null, null);
		expect(moveFloatingFramePip(WIDE, origin, -5000, -5000)).toMatchObject({
			left: WIDE.terminal.left,
			top: WIDE.terminal.top,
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

	it('keeps to its nearest corner as the terminal area changes', () => {
		const first = floatingFramePipBox(WIDE, null, null);
		const nearTopLeft = moveFloatingFramePip(WIDE, first, -2000, -2000);
		const moved = moveFloatingFramePip(WIDE, nearTopLeft, 40, 30);
		const position = floatingFramePipPosition(WIDE, moved);
		expect(position).toEqual({ corner: 'top-left', x: 40, y: 30 });

		const atBottomRight = moveFloatingFramePip(WIDE, first, 2000, 2000);
		const nearBottomRight = floatingFramePipPosition(
			WIDE,
			moveFloatingFramePip(WIDE, atBottomRight, -24, -20),
		);
		expect(nearBottomRight.corner).toBe('bottom-right');
		const narrower: FloatingFrameRegions = {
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

	it('keeps a resize inside the terminal area, moving only the sides it holds', () => {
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
					expect(insideTerminalArea(regions, resized)).toBe(true);
					expect(resized.width).toBeGreaterThanOrEqual(Math.min(200, regions.terminal.width));
					expect(resized.height).toBeGreaterThanOrEqual(Math.min(120, regions.terminal.height));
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
		expect(resizeFloatingFramePip(WIDE, origin, 'left', -5000, 0)).toMatchObject({
			left: WIDE.terminal.left,
		});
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
