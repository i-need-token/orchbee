import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
	floatingFrameBounds,
	floatingFrameClearOfFileBar,
	floatingFrameOpenBox,
	isMostlyUnderFloatingFrame,
} from '../floating-frame-box';
import type { FloatingFrameTier } from '../floating-frame-mode';
import type { FloatingFrameBox, FloatingFrameRegions } from '../floating-frame-regions';

/** The row at the window's top, which a floating frame never enters. */
const ROW = 36;
/** No smaller than a frame ever is, with room to spare: the least size may change below these. */
const AMPLE = { height: 320, width: 480 };
/** More than a frame keeps from the File Bar it has cleared. */
const SLACK = 64;

function shares(first: FloatingFrameBox, second: FloatingFrameBox): boolean {
	return (
		first.left < second.left + second.width &&
		second.left < first.left + first.width &&
		first.top < second.top + second.height &&
		second.top < first.top + first.height
	);
}

function liesOnFileBar(regions: FloatingFrameRegions, box: FloatingFrameBox): boolean {
	return regions.dockedFileBar !== null && shares(regions.dockedFileBar, box);
}

function liesInside(area: FloatingFrameBox, box: FloatingFrameBox): boolean {
	return (
		box.left >= area.left &&
		box.top >= area.top &&
		box.left + box.width <= area.left + area.width &&
		box.top + box.height <= area.top + area.height
	);
}

/** A window without a Sidebar or a File Bar, `width` wide and `height` high below the row. */
function windowOf(width: number, height: number): FloatingFrameRegions {
	return {
		dockedFileBar: null,
		fileBar: null,
		sidebar: 0,
		terminal: { height, left: 0, top: ROW, width },
		width,
	};
}

/** A window whose File Bar stands at one side from top to bottom, `free` wide beside it. */
function besideFileBar(
	atLeft: boolean,
	barWidth: number,
	free: number,
	height: number,
): FloatingFrameRegions {
	return {
		dockedFileBar: { height, left: atLeft ? 0 : free, top: ROW, width: barWidth },
		fileBar: null,
		sidebar: 0,
		terminal: { height, left: atLeft ? barWidth : 0, top: ROW, width: free },
		width: barWidth + free,
	};
}

/** The least size a frame shows at in `regions`: what a box kept smaller is shown as. */
function leastSize(regions: FloatingFrameRegions): Pick<FloatingFrameBox, 'height' | 'width'> {
	const { height, width } = floatingFrameOpenBox(regions, 'default', {
		height: 1,
		left: 0,
		top: ROW,
		width: 1,
	});
	return { height, width };
}

/** A window of any size with a Sidebar and, at times, a File Bar docked anywhere below the row. */
const regionsArbitrary: fc.Arbitrary<FloatingFrameRegions> = fc
	.record({
		amongAreas: fc.boolean(),
		barHeight: fc.integer({ max: 1400, min: 1 }),
		barLeft: fc.integer({ max: 2700, min: 0 }),
		barTop: fc.integer({ max: 1400, min: 0 }),
		barWidth: fc.integer({ max: 2700, min: 1 }),
		docked: fc.boolean(),
		height: fc.integer({ max: 1400, min: 100 }),
		sidebar: fc.integer({ max: 320, min: 0 }),
		terminal: fc.integer({ max: 2400, min: 100 }),
	})
	.map(
		({ amongAreas, barHeight, barLeft, barTop, barWidth, docked, height, sidebar, terminal }) => {
			const width = sidebar + terminal;
			const left = Math.min(barLeft, width - 1);
			const top = ROW + Math.min(barTop, height - 1);
			const dockedFileBar = docked
				? {
						height: Math.min(barHeight, ROW + height - top),
						left,
						top,
						width: Math.min(barWidth, width - left),
					}
				: null;
			return {
				dockedFileBar,
				fileBar: amongAreas ? dockedFileBar : null,
				sidebar,
				terminal: { height, left: sidebar, top: ROW, width: terminal },
				width,
			};
		},
	);

/** A box as any earlier window may have left it, or none. */
const keptArbitrary: fc.Arbitrary<FloatingFrameBox | null> = fc.option(
	fc.record({
		height: fc.integer({ max: 3000, min: 1 }),
		left: fc.integer({ max: 4000, min: 0 }),
		top: fc.integer({ max: 3000, min: 0 }),
		width: fc.integer({ max: 4000, min: 1 }),
	}),
	{ nil: null },
);

/** A window and a kept box that it holds, no smaller than a frame may be there. */
const heldArbitrary = fc
	.record({
		growHeight: fc.integer({ max: 1000, min: 0 }),
		growWidth: fc.integer({ max: 1000, min: 0 }),
		height: fc.integer({ max: 1400, min: 100 }),
		shiftLeft: fc.integer({ max: 1000, min: 0 }),
		shiftTop: fc.integer({ max: 1000, min: 0 }),
		width: fc.integer({ max: 2400, min: 100 }),
	})
	.map(({ growHeight, growWidth, height, shiftLeft, shiftTop, width }) => {
		const regions = windowOf(width, height);
		const least = leastSize(regions);
		const keptWidth = least.width + Math.floor(((width - least.width) * growWidth) / 1000);
		const keptHeight = least.height + Math.floor(((height - least.height) * growHeight) / 1000);
		const kept: FloatingFrameBox = {
			height: keptHeight,
			left: Math.floor(((width - keptWidth) * shiftLeft) / 1000),
			top: ROW + Math.floor(((height - keptHeight) * shiftTop) / 1000),
			width: keptWidth,
		};
		return { kept, regions };
	});

/** A File Bar at a side, and a kept box that the window beside the File Bar holds with room to spare. */
const roomyArbitrary = fc
	.record({
		atLeft: fc.boolean(),
		barWidth: fc.integer({ max: 480, min: 160 }),
		height: fc.integer({ max: 1200, min: 700 }),
		kept: fc.record({
			height: fc.integer({ max: 700, min: AMPLE.height }),
			left: fc.integer({ max: 3000, min: 0 }),
			top: fc.integer({ max: 1300, min: 0 }),
			width: fc.integer({ max: 900, min: AMPLE.width }),
		}),
		spare: fc.integer({ max: 600, min: SLACK }),
	})
	.map(({ atLeft, barWidth, height, kept, spare }) => ({
		kept,
		regions: besideFileBar(atLeft, barWidth, kept.width + spare, height),
	}));

/** A File Bar at a side, and a kept box wider than the window beside the File Bar. */
const narrowArbitrary = fc
	.record({
		atLeft: fc.boolean(),
		barWidth: fc.integer({ max: 480, min: 160 }),
		free: fc.integer({ max: 900, min: AMPLE.width + SLACK }),
		height: fc.integer({ max: 1200, min: 700 }),
		kept: fc.record({
			height: fc.integer({ max: 700, min: AMPLE.height }),
			left: fc.integer({ max: 3000, min: 0 }),
			top: fc.integer({ max: 1300, min: 0 }),
		}),
		wider: fc.integer({ max: 160, min: 1 }),
	})
	.map(({ atLeft, barWidth, free, height, kept, wider }) => ({
		free,
		kept: { ...kept, width: free + wider },
		regions: besideFileBar(atLeft, barWidth, free, height),
	}));

describe('open floating frame box', () => {
	it('stays inside the window below the 36px row, whatever was kept and however small the window', () => {
		fc.assert(
			fc.property(
				regionsArbitrary,
				fc.constantFrom<FloatingFrameTier>('default', 'full'),
				keptArbitrary,
				(regions, tier, kept) => {
					expect(
						liesInside(floatingFrameBounds(regions), floatingFrameOpenBox(regions, tier, kept)),
					).toBe(true);
				},
			),
		);
	});

	it('shows a kept box that the window holds where and as large as it was kept', () => {
		fc.assert(
			fc.property(heldArbitrary, ({ kept, regions }) => {
				expect(floatingFrameOpenBox(regions, 'default', kept)).toEqual(kept);
			}),
		);
	});

	it('leaves a File Bar among the Areas clear wherever a part beside it has room', () => {
		const place = fc.double({ max: 1, min: 0, noNaN: true });
		const size = fc.double({ max: 1, min: 0.1, noNaN: true });
		fc.assert(
			fc.property(
				fc.integer({ max: 3000, min: 816 }),
				fc.integer({ max: 2000, min: 576 }),
				fc.tuple(place, place, size, size),
				(width, height, [x, y, across, down]) => {
					const terminal = { height, left: 250, top: ROW, width };
					// No more than half of the area each way, so that a part beside it always has room.
					const bar = { height: (height / 2) * down, width: (width / 2) * across };
					const fileBar = {
						...bar,
						left: terminal.left + (width - bar.width) * x,
						top: terminal.top + (height - bar.height) * y,
					};
					const box = floatingFrameOpenBox(
						{ dockedFileBar: fileBar, fileBar, sidebar: 250, terminal, width: 250 + width },
						'default',
						null,
					);
					const roomBeside =
						Math.max(fileBar.left - 250, 250 + width - fileBar.left - fileBar.width) >= 408 ||
						Math.max(fileBar.top - ROW, ROW + height - fileBar.top - fileBar.height) >= 288;
					expect(shares(box, fileBar)).toBe(!roomBeside);
				},
			),
		);
	});
});

describe('floating frame cleared of the docked File Bar', () => {
	it('stays as it is or ends clear of the File Bar, inside the window and no smaller than a frame may be', () => {
		fc.assert(
			fc.property(regionsArbitrary, keptArbitrary, (regions, kept) => {
				const box = floatingFrameOpenBox(regions, 'default', kept);
				const cleared = floatingFrameClearOfFileBar(regions, box);
				const least = leastSize(regions);

				expect(liesOnFileBar(regions, box) || cleared === box).toBe(true);
				expect(cleared === box || !liesOnFileBar(regions, cleared)).toBe(true);
				expect(liesInside(floatingFrameBounds(regions), cleared)).toBe(true);
				expect(cleared.width).toBeLessThanOrEqual(box.width);
				expect(cleared.height).toBeLessThanOrEqual(box.height);
				expect(cleared.width).toBeGreaterThanOrEqual(least.width);
				expect(cleared.height).toBeGreaterThanOrEqual(least.height);
			}),
		);
	});

	it('moves sideways and keeps its size where the window beside the File Bar holds it', () => {
		fc.assert(
			fc.property(roomyArbitrary, ({ kept, regions }) => {
				const box = floatingFrameOpenBox(regions, 'default', kept);
				const cleared = floatingFrameClearOfFileBar(regions, box);

				expect(liesOnFileBar(regions, cleared)).toBe(false);
				expect([cleared.width, cleared.height, cleared.top]).toEqual([
					box.width,
					box.height,
					box.top,
				]);
			}),
		);
	});

	it('gets narrower only by what the File Bar takes where no move clears it', () => {
		fc.assert(
			fc.property(narrowArbitrary, ({ free, kept, regions }) => {
				const box = floatingFrameOpenBox(regions, 'default', kept);
				const cleared = floatingFrameClearOfFileBar(regions, box);

				expect(liesOnFileBar(regions, cleared)).toBe(false);
				expect([cleared.height, cleared.top]).toEqual([box.height, box.top]);
				expect(cleared.width).toBeLessThanOrEqual(free);
				expect(cleared.width).toBeGreaterThanOrEqual(free - SLACK);
			}),
		);
	});
});

describe('what lies mostly under a floating frame', () => {
	it('is what the frame covers by more than half', () => {
		fc.assert(
			fc.property(
				fc.record({
					covered: fc.integer({ max: 800, min: 0 }),
					height: fc.integer({ max: 800, min: 1 }),
					left: fc.integer({ max: 2000, min: 0 }),
					top: fc.integer({ max: 2000, min: 0 }),
					width: fc.integer({ max: 800, min: 1 }),
				}),
				({ covered, height, left, top, width }) => {
					const under = Math.min(covered, width);
					const frame = {
						height: height + 200,
						left: left - 300,
						top: top - 100,
						width: 300 + under,
					};

					expect(isMostlyUnderFloatingFrame(frame, { height, left, top, width })).toBe(
						under * 2 > width,
					);
				},
			),
		);
	});
});
