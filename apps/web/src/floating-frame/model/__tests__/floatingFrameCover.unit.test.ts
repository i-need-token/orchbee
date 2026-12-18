import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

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
			terminal: { height, left: terminalLeft, top: row, width: terminal },
			width: terminalLeft + terminal + divider + fileBar,
		};
	});

const tierArbitrary = fc.constantFrom('default', 'full');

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

	it('dims the File Bar at the layout end only expanded', () => {
		fc.assert(
			fc.property(regionsArbitrary, (regions) => {
				expect(floatingFrameCover(regions, 'default')).toEqual(regions.terminal);
				const full = floatingFrameCover(regions, 'full');
				expect(full.left).toBe(0);
				expect(full.width).toBe(regions.width);
			}),
		);
	});
});
