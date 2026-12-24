import fc from 'fast-check';
import { describe, expect, it, test } from 'vitest';

import { floatingFrameOpenBox } from '../floating-frame-box';
import { floatingFrameCover, type FloatingFrameRegions } from '../floatingFrameCover';

/** A window laid out as the Workbench lays it: Sidebar, divider, terminal area, File Bar. */
const regionsArbitrary = fc
	.record({
		divider: fc.integer({ max: 8, min: 0 }),
		fileBar: fc.integer({ max: 900, min: 0 }),
		height: fc.integer({ max: 2000, min: 1 }),
		row: fc.integer({ max: 80, min: 0 }),
		sidebar: fc.option(fc.integer({ max: 600, min: 1 }), { nil: null }),
		terminal: fc.integer({ max: 3000, min: 1 }),
	})
	.map(({ divider, fileBar, height, row, sidebar, terminal }): FloatingFrameRegions => {
		const terminalLeft = sidebar === null ? 0 : sidebar + divider;
		return {
			fileBar: null,
			sidebar: terminalLeft,
			terminal: { height, left: terminalLeft, top: row, width: terminal },
			width: terminalLeft + terminal + divider + fileBar,
		};
	});

const tierArbitrary = fc.constantFrom('default', 'full');

test('the open frame leaves a File Bar among the Areas clear wherever a part beside it has room', () => {
	const share = fc.double({ max: 1, min: 0, noNaN: true });
	fc.assert(
		fc.property(
			fc.integer({ max: 3000, min: 816 }),
			fc.integer({ max: 2000, min: 576 }),
			fc.tuple(share, share, share, share),
			(width, height, [x, y, across, down]) => {
				const terminal = { height, left: 250, top: 36, width };
				// No more than half of the area each way, so that a part beside it always has room.
				const bar = { height: (height / 2) * down, width: (width / 2) * across };
				const fileBar = {
					...bar,
					left: terminal.left + (width - bar.width) * x,
					top: terminal.top + (height - bar.height) * y,
				};
				const box = floatingFrameOpenBox(
					{ fileBar, sidebar: 250, terminal, width: 250 + width },
					'default',
					null,
				);
				const apart =
					box.left >= fileBar.left + fileBar.width ||
					box.left + box.width <= fileBar.left ||
					box.top >= fileBar.top + fileBar.height ||
					box.top + box.height <= fileBar.top;
				const roomBeside =
					Math.max(fileBar.left - 250, 250 + width - fileBar.left - fileBar.width) >= 408 ||
					Math.max(fileBar.top - 36, 36 + height - fileBar.top - fileBar.height) >= 288;
				expect(apart).toBe(roomBeside);
			},
		),
	);
});

describe('floatingFrameCover', () => {
	it('starts every tier below the 36px row and reaches the window bottom', () => {
		fc.assert(
			fc.property(regionsArbitrary, tierArbitrary, (regions, tier) => {
				const cover = floatingFrameCover(regions, tier);
				expect(cover.top).toBe(regions.terminal.top);
				expect(cover.height).toBe(regions.terminal.height);
			}),
		);
	});

	it('dims what stands beside the terminal area only expanded', () => {
		fc.assert(
			fc.property(regionsArbitrary, (regions) => {
				const open = floatingFrameCover(regions, 'default');
				expect(open).toMatchObject({ ...regions.terminal, gap: null });
				const full = floatingFrameCover(regions, 'full');
				expect(full.left).toBe(0);
				expect(full.width).toBe(regions.width);
			}),
		);
	});
});
