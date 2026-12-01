import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { squeezeFileTabs, type FileTabSlot } from '../squeezeFileTabs';

const GAP = 4;

/** Lays tabs of these widths out along a row from 0, with the gap between them. */
function layOut(widths: readonly number[]): FileTabSlot[] {
	let start = 0;
	return widths.map((size) => {
		const slot = { size, start };
		start += size + GAP;
		return slot;
	});
}

function at<Item>(items: readonly Item[], place: number): Item {
	const item = items[place];
	if (item === undefined) throw new Error(`Nothing at ${place}.`);
	return item;
}

/** A row of tabs, the tabs a drag holds, the pressed one of them, and where the pointer puts it. */
const drag = fc
	.array(fc.integer({ max: 240, min: 24 }), { maxLength: 12, minLength: 2 })
	.chain((widths) =>
		fc.record({
			held: fc.subarray([...widths.keys()], { minLength: 1 }),
			pressed: fc.nat(),
			start: fc.integer({ max: 3200, min: -400 }),
			widths: fc.constant(widths),
		}),
	)
	.map(({ held, pressed, start, widths }) => ({
		held,
		pressed: at(held, pressed % held.length),
		start,
		widths,
	}));

describe('squeezeFileTabs', () => {
	it('slides every other tab to the slot the shown move gives it, and keeps the held ones together in the row', () => {
		fc.assert(
			fc.property(drag, ({ held, pressed, start, widths }) => {
				const slots = layOut(widths);
				const { index, offsets } = squeezeFileTabs(slots, held, pressed, start, GAP);
				const order = [...widths.keys()].filter((place) => !held.includes(place));
				order.splice(index, 0, ...held);
				const moved = layOut(order.map((place) => at(widths, place)));
				const shown = (tab: number): number => at(slots, tab).start + at(offsets, tab);
				const others = order.filter((tab) => !held.includes(tab));
				// Released, the row stands where the drag showed it, so nothing jumps.
				expect(others.map(shown)).toEqual(others.map((tab) => at(moved, order.indexOf(tab)).start));
				const gathered = layOut(held.map((tab) => at(widths, tab)));
				expect(held.map(shown)).toEqual(gathered.map((slot) => shown(at(held, 0)) + slot.start));
				const last = at(slots, slots.length - 1);
				const end = at(held, held.length - 1);
				expect(shown(at(held, 0))).toBeGreaterThanOrEqual(0);
				expect(shown(end) + at(widths, end)).toBeLessThanOrEqual(last.start + last.size);
			}),
		);
	});

	it('moves the held tabs no nearer the start as the pointer goes on, and keeps the others on their sides of the pressed one where it began', () => {
		fc.assert(
			fc.property(
				drag,
				fc.integer({ max: 400, min: 0 }),
				({ held, pressed, start, widths }, step) => {
					const slots = layOut(widths);
					const here = squeezeFileTabs(slots, held, pressed, start, GAP);
					expect(
						squeezeFileTabs(slots, held, pressed, start + step, GAP).index,
					).toBeGreaterThanOrEqual(here.index);
					const began = squeezeFileTabs(slots, held, pressed, at(slots, pressed).start, GAP);
					const others = [...widths.keys()].filter((place) => !held.includes(place));
					expect(began.index).toBe(others.filter((place) => place < pressed).length);
					expect(at(began.offsets, pressed)).toBe(0);
				},
			),
		);
	});
});
