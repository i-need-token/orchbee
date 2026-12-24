import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { GraphRowPlaces } from '../graph-row-places';

const COUNT = 30;

describe('the places of rows of several heights', () => {
	it('follow each other without a gap, and a place leads to the row that covers it', () => {
		const linesArbitrary = fc.uniqueArray(
			fc.tuple(fc.nat({ max: COUNT - 1 }), fc.integer({ max: 12, min: 2 })),
			{ selector: ([row]) => row },
		);
		fc.assert(
			fc.property(linesArbitrary, (lines) => {
				const places = new GraphRowPlaces(COUNT, new Map(lines));
				const usual = new GraphRowPlaces(COUNT, new Map()).height(0);
				let place = 0;
				for (let row = 0; row < COUNT; row += 1) {
					const height = places.height(row);
					expect(places.top(row)).toBe(place);
					expect(height).toBeGreaterThanOrEqual(usual);
					expect(height > usual).toBe(lines.some(([tall]) => tall === row));
					for (const past of [0, height / 2, height - 1]) {
						expect(places.rowAt(place + past)).toBe(row);
					}
					place += height;
				}
				expect(places.top(COUNT)).toBe(place);
			}),
		);
	});
});
