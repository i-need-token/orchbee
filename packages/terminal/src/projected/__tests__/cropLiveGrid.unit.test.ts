import { describe, expect, it } from 'vitest';

import { cropLiveGrid } from '../cropLiveGrid';

// The cross-Client rule: a smaller viewer keeps the prompt in view without resizing the terminal.
describe('cropLiveGrid', () => {
	it('shows the whole grid from its origin when the surface is large enough', () => {
		expect(
			cropLiveGrid(
				{ columns: 80, cursor: { column: 79, row: 23, visible: true }, rows: 24 },
				100,
				30,
			),
		).toEqual({ clipped: false, column: 0, columns: 80, row: 0, rows: 24 });
	});

	it('keeps a cursor beyond the surface on its last visible row and column', () => {
		expect(
			cropLiveGrid(
				{ columns: 120, cursor: { column: 100, row: 39, visible: true }, rows: 40 },
				80,
				24,
			),
		).toEqual({ clipped: true, column: 21, columns: 80, row: 16, rows: 24 });
	});

	it('stays at the origin while the cursor is already visible there', () => {
		expect(
			cropLiveGrid(
				{ columns: 120, cursor: { column: 2, row: 0, visible: true }, rows: 40 },
				80,
				24,
			),
		).toEqual({ clipped: true, column: 0, columns: 80, row: 0, rows: 24 });
	});

	it('shows the bottom-left corner while the cursor is hidden', () => {
		expect(
			cropLiveGrid(
				{ columns: 120, cursor: { column: 100, row: 3, visible: false }, rows: 40 },
				80,
				24,
			),
		).toEqual({ clipped: true, column: 0, columns: 80, row: 16, rows: 24 });
	});

	it('crops only the axis that does not fit', () => {
		expect(
			cropLiveGrid(
				{ columns: 60, cursor: { column: 59, row: 39, visible: true }, rows: 40 },
				80,
				24,
			),
		).toEqual({ clipped: true, column: 0, columns: 60, row: 16, rows: 24 });
	});

	describe('with an end row for a hidden cursor', () => {
		const hidden = { columns: 120, cursor: { column: 100, row: 3, visible: false }, rows: 40 };

		it('ends at that row, so content above blank rows stays in view', () => {
			expect(cropLiveGrid(hidden, 80, 24, { hiddenCursorEndRow: 10 })).toEqual({
				clipped: true,
				column: 0,
				columns: 80,
				row: 0,
				rows: 24,
			});
			expect(cropLiveGrid(hidden, 80, 24, { hiddenCursorEndRow: 30 }).row).toBe(7);
		});

		it('keeps the bottom rows when that row is the bottom or none is given', () => {
			expect(cropLiveGrid(hidden, 80, 24, { hiddenCursorEndRow: 39 }).row).toBe(16);
			expect(cropLiveGrid(hidden, 80, 24, {}).row).toBe(16);
		});

		it('stays inside the grid for a row with no content', () => {
			expect(cropLiveGrid(hidden, 80, 24, { hiddenCursorEndRow: -1 }).row).toBe(0);
			expect(cropLiveGrid(hidden, 80, 24, { hiddenCursorEndRow: 99 }).row).toBe(16);
		});

		it('leaves a visible cursor to the shared rule', () => {
			expect(
				cropLiveGrid({ ...hidden, cursor: { column: 100, row: 39, visible: true } }, 80, 24, {
					hiddenCursorEndRow: 5,
				}).row,
			).toBe(16);
		});
	});
});
