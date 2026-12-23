import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { GitGraphCommits } from '../../../file-session';
import { layGraph, type GraphLayout } from '../graph-layout';
import { NO_ROW } from '../graph-rows';
import { joinMatches } from '../joinMatches';
import { orderCommits } from '../orderCommits';

/** The parents of each commit, by row; every one is further down, or -1 where it is not shown. */
type History = readonly (readonly number[])[];

const MOST_COMMITS = 40;
const NAME_LENGTH = 20;

// Most parents are near, as in a real history, and some so far away that their lines are cut.
const stepsArbitrary = fc.oneof(
	{ arbitrary: fc.nat({ max: 3 }), weight: 3 },
	{ arbitrary: fc.nat({ max: MOST_COMMITS }), weight: 1 },
);
const historyArbitrary: fc.Arbitrary<History> = fc
	.array(fc.array(stepsArbitrary, { maxLength: 3 }), { maxLength: MOST_COMMITS, minLength: 1 })
	.map((commits) =>
		commits.map((steps, row) => [
			...new Set(steps.map((step) => (row + 1 + step < commits.length ? row + 1 + step : NO_ROW))),
		]),
	);
const picksArbitrary = fc.array(fc.boolean(), {
	maxLength: MOST_COMMITS,
	minLength: MOST_COMMITS,
});

function commitsOf(history: History, times: readonly number[] = []): GitGraphCommits {
	const parentStarts = new Int32Array(history.length + 1);
	for (const [row, parents] of history.entries()) {
		parentStarts[row + 1] = (parentStarts[row] ?? 0) + parents.length;
	}
	const names = new Uint8Array(history.length * NAME_LENGTH);
	for (const row of history.keys()) names[row * NAME_LENGTH] = row;
	return {
		count: history.length,
		nameLength: NAME_LENGTH,
		names,
		parents: Int32Array.from(history.flat()),
		parentStarts,
		times: Float64Array.from(history, (_, row) => times[row] ?? 0),
	};
}

function historyOf({
	count,
	parents,
	parentStarts,
}: Pick<GitGraphCommits, 'count' | 'parents' | 'parentStarts'>): History {
	return Array.from({ length: count }, (_, row) =>
		Array.from(parents.subarray(parentStarts[row], parentStarts[row + 1])),
	);
}

function sorted(rows: Iterable<number>): readonly number[] {
	return [...rows].sort((one, other) => one - other);
}

/** The rows each one leads to over others, however far; only through those that may be passed. */
function reachable(history: History, passes: (row: number) => boolean): readonly Set<number>[] {
	const found = history.map(() => new Set<number>());
	for (let row = history.length - 1; row >= 0; row -= 1) {
		for (const parent of history[row] ?? []) {
			if (parent === NO_ROW || !passes(parent)) continue;
			found[row]?.add(parent);
			for (const further of found[parent] ?? []) found[row]?.add(further);
		}
	}
	return found;
}

/** The commits that the lines from one lead to first, as someone follows them down the picture. */
function followed({ bends, columns, count, ends, runs }: GraphLayout, from: number): number[] {
	const reached = (ends.get(from) ?? []).flatMap(({ rows, up }) => (up ? [] : rows));
	let at = new Set([columns[from] ?? 0]);
	for (let row = from; row + 1 < count && at.size > 0; row += 1) {
		const next = new Set<number>();
		for (const [run, column] of runs.columns.entries()) {
			const goesOn = (runs.firsts[run] ?? 0) <= row && row < (runs.lasts[run] ?? 0);
			if (goesOn && at.has(column)) next.add(column);
		}
		const { items, starts } = bends.byRow;
		for (const bend of items.slice(starts[row], starts[row + 1])) {
			if (at.has(bends.from[bend] ?? NO_ROW)) next.add(bends.to[bend] ?? 0);
		}
		if (next.delete(columns[row + 1] ?? NO_ROW)) reached.push(row + 1);
		at = next;
	}
	return reached;
}

describe('the shape of a graph', () => {
	it('puts every commit above what it was made on, whatever the clocks said', () => {
		fc.assert(
			fc.property(
				historyArbitrary,
				fc.array(fc.nat({ max: 5 }), { maxLength: MOST_COMMITS, minLength: MOST_COMMITS }),
				fc.array(fc.nat(), { maxLength: MOST_COMMITS, minLength: MOST_COMMITS }),
				fc.constantFrom('date' as const, 'topological' as const),
				fc.nat(),
				(history, times, shuffle, order, head) => {
					// The walk's own order: where each commit stands in it, by its row in the history.
					const walk = [...history.keys()].sort(
						(one, other) => (shuffle[one] ?? 0) - (shuffle[other] ?? 0),
					);
					const walked = walk.map((row) =>
						(history[row] ?? []).map((parent) => walk.indexOf(parent)),
					);
					const name = (head % walk.length).toString(16).padStart(2, '0').padEnd(40, '0');
					const ordered = orderCommits(commitsOf(walked, times), order, name);
					const from = (row: number): number => ordered.names[row * NAME_LENGTH] ?? NO_ROW;
					expect(sorted(walk.map((_, row) => from(row)))).toEqual([...walk.keys()]);
					for (const [row, parents] of historyOf(ordered).entries()) {
						expect(parents.every((parent) => parent === NO_ROW || parent > row)).toBe(true);
						expect(parents.map((parent) => (parent === NO_ROW ? NO_ROW : from(parent)))).toEqual(
							walked[from(row)],
						);
					}
				},
			),
		);
	});

	it('leads from each commit to exactly the ones it was made on', () => {
		fc.assert(
			fc.property(
				historyArbitrary,
				fc.integer({ max: 12, min: 1 }),
				fc.array(fc.integer({ max: MOST_COMMITS - 1, min: NO_ROW }), {
					maxLength: 5,
					minLength: 5,
				}),
				(history, lanes, named) => {
					const [current, trunk, upstream, ...tips] = named.map((row) =>
						row < history.length ? row : NO_ROW,
					);
					const layout = layGraph({
						apart: () => false,
						colorKey: (top) => top,
						current: current ?? NO_ROW,
						lanes,
						rows: commitsOf(history),
						tips: tips.filter((row) => row !== NO_ROW),
						trunk: trunk ?? NO_ROW,
						uncommitted: NO_ROW,
						upstream: upstream ?? NO_ROW,
					});
					for (const [row, parents] of history.entries()) {
						const shown = parents.filter((parent) => parent !== NO_ROW);
						expect(sorted(new Set(followed(layout, row)))).toEqual(sorted(shown));
						// The end of a line that was cut leads back up as well.
						const ends = layout.ends.get(row) ?? [];
						for (const parent of ends.flatMap(({ rows, up }) => (up ? [] : rows))) {
							const above = (layout.ends.get(parent) ?? []).filter(({ up }) => up);
							expect(above.flatMap(({ rows }) => rows)).toContain(row);
						}
					}
				},
			),
		);
	});

	it('joins only some commits as the whole history does', () => {
		fc.assert(
			fc.property(historyArbitrary, picksArbitrary, picksArbitrary, (history, matching, within) => {
				const marks = (picks: readonly boolean[]): Uint8Array =>
					Uint8Array.from(history, (_, row) => (picks[row] === true ? 1 : 0));
				const { kept, parents, parentStarts } = joinMatches({
					commits: commitsOf(history),
					matches: marks(matching),
					within: marks(within),
				});
				const left = historyOf({ count: history.length, parents, parentStarts });
				const before = reachable(history, (row) => within[row] === true);
				const after = reachable(left, () => true);
				const rows = [...history.keys()];
				const stays = rows.filter((row) => kept[row] === 1);
				const wanted = rows.filter((row) => matching[row] === true && within[row] === true);
				expect(stays).toEqual(expect.arrayContaining(wanted));
				// What was not asked for stays only where it brings two together.
				const others = stays.filter((row) => !wanted.includes(row));
				expect(others.filter((row) => (left[row] ?? []).length < 2)).toEqual([]);
				expect(stays.map((row) => sorted(after[row] ?? []))).toEqual(
					stays.map((row) => sorted(before[row] ?? []).filter((other) => kept[other] === 1)),
				);
				// No line runs beside a way that leads there anyway.
				const beside = left.filter((joins) =>
					joins.some((row) => joins.some((other) => after[other]?.has(row))),
				);
				expect(beside).toEqual([]);
			}),
		);
	});
});
