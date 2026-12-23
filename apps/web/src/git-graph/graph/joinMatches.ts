import type { GitGraphCommits } from '../../file-session';

/** What leads to no commit that is left. */
const NOWHERE = -1;

interface MatchesRequest {
	readonly commits: GitGraphCommits;
	/** The commits asked for, a 1 for each, by row. */
	readonly matches: Uint8Array;
	/** The commits that may show at all, a 1 for each, by row. */
	readonly within: Uint8Array;
}

/** What is left of a history once only some of its commits show, by the rows of the whole. */
export interface JoinedMatches {
	/** A 1 for each commit left. */
	readonly kept: Uint8Array;
	/** The commit left that each one leads to first, itself if it is left; -1 for none. */
	readonly leads: Int32Array;
	/** The commits left that each of them leads to, first parent first. */
	readonly parents: Int32Array;
	/** Where each one's start in `parents`; one longer than there are commits. */
	readonly parentStarts: Int32Array;
}

/**
 * Leaves only some commits of a history, each made on the nearest of them behind it. A merge stays as
 * well where it brings two together that did not know of each other: without it, work that was merged
 * would look as if it still stood apart.
 */
export function joinMatches({
	commits: { count, parentStarts, parents },
	matches,
	within,
}: MatchesRequest): JoinedMatches {
	const kept = new Uint8Array(count);
	const leads = new Int32Array(count).fill(NOWHERE);
	const joined = new Map<number, readonly number[]>();
	/** What was found of two commits before, since one merge after another brings the same two. */
	const known = new Map<number, readonly number[]>();
	const withoutPassed = (rows: readonly number[]): readonly number[] => {
		const [first = 0, second = 0] = rows;
		const pair = rows.length === 2 ? first * count + second : null;
		const before = pair === null ? undefined : known.get(pair);
		if (before !== undefined) return before;
		const lowest = Math.max(...rows);
		const passed = new Set<number>();
		const open = [...rows];
		for (let row = open.pop(); row !== undefined; row = open.pop()) {
			for (const parent of joined.get(row) ?? []) {
				if (parent > lowest || passed.has(parent)) continue;
				passed.add(parent);
				open.push(parent);
			}
		}
		const left = rows.filter((row) => !passed.has(row));
		if (pair !== null) known.set(pair, left);
		return left;
	};

	let edges = 0;
	for (let row = count - 1; row >= 0; row -= 1) {
		if (within[row] !== 1) continue;
		const nearest: number[] = [];
		const end = parentStarts[row + 1] ?? 0;
		for (let at = parentStarts[row] ?? 0; at < end; at += 1) {
			const lead = leads[parents[at] ?? NOWHERE] ?? NOWHERE;
			if (lead !== NOWHERE && !nearest.includes(lead)) nearest.push(lead);
		}
		const left = nearest.length < 2 ? nearest : withoutPassed(nearest);
		if (matches[row] !== 1 && left.length < 2) {
			leads[row] = left[0] ?? NOWHERE;
			continue;
		}
		kept[row] = 1;
		leads[row] = row;
		joined.set(row, left);
		edges += left.length;
	}

	const starts = new Int32Array(count + 1);
	const ways = new Int32Array(edges);
	let filled = 0;
	for (let row = 0; row < count; row += 1) {
		starts[row] = filled;
		for (const parent of joined.get(row) ?? []) {
			ways[filled] = parent;
			filled += 1;
		}
	}
	starts[count] = filled;
	return { kept, leads, parents: ways, parentStarts: starts };
}
