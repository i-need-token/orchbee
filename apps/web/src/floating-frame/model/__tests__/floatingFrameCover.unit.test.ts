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
			dockedFileBar: null,
			fileBar: null,
			sidebar: terminalLeft,
			terminal: { height, left: terminalLeft, top: row, width: terminal },
			width: terminalLeft + terminal + divider + fileBar,
		};
	});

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
					{ dockedFileBar: fileBar, fileBar, sidebar: 250, terminal, width: 250 + width },
					'default',
					null,
				);
				// Clear of the File Bar: the frame shares no area with it.
				const sharedWidth =
					Math.min(box.left + box.width, fileBar.left + fileBar.width) -
					Math.max(box.left, fileBar.left);
				const sharedHeight =
					Math.min(box.top + box.height, fileBar.top + fileBar.height) -
					Math.max(box.top, fileBar.top);
				const apart = sharedWidth <= 0 || sharedHeight <= 0;
				const roomBeside =
					Math.max(fileBar.left - 250, 250 + width - fileBar.left - fileBar.width) >= 408 ||
					Math.max(fileBar.top - 36, 36 + height - fileBar.top - fileBar.height) >= 288;
				expect(apart).toBe(roomBeside);
			},
		),
	);
});

describe('floatingFrameCover', () => {
	it('covers the terminal area alone, below the 36px row and down to the window bottom', () => {
		fc.assert(
			fc.property(regionsArbitrary, (regions) => {
				expect(floatingFrameCover(regions)).toMatchObject({ ...regions.terminal, gap: null });
			}),
		);
	});
});
