import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { planCanvasPaint } from '../canvas-paint-plan';

type Keys = readonly (string | null)[];

/** What the pixels of one row show: its own key between the two whose ink may reach into it. */
type PaintedRow = readonly [above: string, own: string, below: string];

/** The whole picture of a frame. A null row shows something no other frame shows. */
function paintedWhole(keys: Keys, frame: string): readonly PaintedRow[] {
	const name = (row: number): string =>
		keys[row] === undefined ? '' : (keys[row] ?? `${frame} ${row}`);
	return keys.map((_, row) => [name(row - 1), name(row), name(row + 1)]);
}

/** The picture after a frame that follows the plan, on a canvas that shows `painted`. */
function paintedByPlan(painted: Keys, next: Keys, movable: boolean): readonly PaintedRow[] {
	const plan = planCanvasPaint(painted, next, () => movable);
	const before = paintedWhole(painted, 'before');
	const whole = paintedWhole(next, 'next');
	return next.map((_, row) => {
		const anew = plan.bands.some((band) => row >= band.start && row < band.end);
		return (anew ? whole[row] : before[row - plan.shift]) ?? ['blank', 'blank', 'blank'];
	});
}

const rowKey = fc.oneof(
	{ arbitrary: fc.integer({ max: 40, min: 0 }).map((line) => `line ${line}`), weight: 5 },
	{ arbitrary: fc.constant('empty'), weight: 2 },
	{ arbitrary: fc.constant(null), weight: 1 },
);

/** A frame and the next one, which moved by some rows and changed in some. */
const frames = fc.integer({ max: 14, min: 1 }).chain((rows) => {
	const keys = fc.array(rowKey, { maxLength: rows, minLength: rows });
	const changes = fc.array(fc.option(rowKey, { freq: 5, nil: undefined }), {
		maxLength: rows,
		minLength: rows,
	});
	return fc
		.tuple(keys, keys, changes, fc.integer({ max: rows, min: -rows }))
		.map(([painted, appearing, changed, moved]) => ({
			next: painted.map((_, row): string | null => {
				const change = changed[row];
				const from = painted[row - moved];
				if (change !== undefined) return change;
				return from === undefined ? (appearing[row] ?? null) : from;
			}),
			painted,
		}));
});

const lines = (from: number): readonly string[] =>
	Array.from({ length: 48 }, (_, row) => `line ${from + row}`);

describe('planCanvasPaint', () => {
	it('leaves the picture that painting the whole canvas would', () => {
		fc.assert(
			fc.property(frames, fc.boolean(), ({ next, painted }, movable) => {
				expect(paintedByPlan(painted, next, movable)).toEqual(paintedWhole(next, 'next'));
				expect(paintedByPlan([], next, movable)).toEqual(paintedWhole(next, 'next'));
			}),
			{ numRuns: 1000 },
		);
	});

	it('paints little of a screen that scrolled or changed in one row', () => {
		const paintedRows = (next: Keys): number =>
			planCanvasPaint(lines(100), next, () => true).bands.reduce(
				(total, band) => total + band.end - band.start,
				0,
			);
		const marked = lines(100).map((line, row) => (row === 20 ? 'another mark' : line));
		for (const next of [lines(97), lines(103), marked]) expect(paintedRows(next)).toBeLessThan(10);
		expect(paintedRows(lines(100))).toBe(0);
	});
});
