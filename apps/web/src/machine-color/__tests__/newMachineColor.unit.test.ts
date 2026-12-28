import { channels, difference } from '@orchbee/design-tokens/color-math';
import { describe, expect, it } from 'vitest';

import { DARK_SURFACE, LIGHT_SURFACE, readableColor } from '../../color';
import { newMachineColor } from '../machine-color';

describe('a new machine color', () => {
	it('stands apart from the other machines and reads in both themes', () => {
		const taken: string[] = [];
		for (let machine = 0; machine < 4; machine += 1) {
			const color = newMachineColor(taken);
			for (const other of taken) {
				expect(difference(channels(color), channels(other))).toBeGreaterThan(0.05);
			}
			expect(readableColor(color, LIGHT_SURFACE, true)).toBe(color);
			expect(readableColor(color, DARK_SURFACE, false)).toBe(color);
			taken.push(color);
		}
	});
});
