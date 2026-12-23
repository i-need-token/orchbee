import type { GitGraphCommits } from '../../file-session';
import { NO_ROW, reachedFrom } from './graph-rows';

/** How far two commits are apart: the commits only one of them has. */
export interface GraphDistance {
	/** The commits the first has and the second lacks, by row. */
	readonly ahead: readonly number[];
	readonly behind: readonly number[];
}

/** Every commit that was made on this one, itself included, a 1 for each. */
export function descendantsOf(commits: GitGraphCommits, row: number): Uint8Array {
	const { parentStarts, parents } = commits;
	const found = new Uint8Array(commits.count);
	if (row < 0) return found;
	found[row] = 1;
	for (let child = row - 1; child >= 0; child -= 1) {
		const end = parentStarts[child + 1] ?? 0;
		for (let at = parentStarts[child] ?? 0; at < end; at += 1) {
			if (found[parents[at] ?? NO_ROW] !== 1) continue;
			found[child] = 1;
			break;
		}
	}
	return found;
}

const FIRST = 1;
const SECOND = 2;

/**
 * The commits that only one of two has. It walks down from the higher one and stops where nothing is
 * left that only one of them has, so two branches close to each other cost next to nothing.
 */
export function distanceBetween(
	{ count, parentStarts, parents }: GitGraphCommits,
	first: number,
	second: number,
): GraphDistance {
	const ahead: number[] = [];
	const behind: number[] = [];
	if (first < 0 || second < 0 || first === second) return { ahead, behind };
	const start = Math.min(first, second);
	const sides = new Map<number, number>();
	sides.set(first, FIRST);
	sides.set(second, (sides.get(second) ?? 0) | SECOND);
	// How many of the rows still to come have only one side.
	let open = 2;
	for (let row = start; row < count && open > 0; row += 1) {
		const side = sides.get(row);
		if (side === undefined) continue;
		sides.delete(row);
		if (side !== (FIRST | SECOND)) {
			open -= 1;
			(side === FIRST ? ahead : behind).push(row);
		}
		const end = parentStarts[row + 1] ?? 0;
		for (let at = parentStarts[row] ?? 0; at < end; at += 1) {
			const parent = parents[at] ?? NO_ROW;
			if (parent === NO_ROW) continue;
			const before = sides.get(parent) ?? 0;
			const after = before | side;
			if (before === after) continue;
			sides.set(parent, after);
			if (before === 0 && after !== (FIRST | SECOND)) open += 1;
			else if (before !== 0) open -= 1;
		}
	}
	return { ahead, behind };
}

/** Whether a commit has another one in its history, itself included. */
export function isAncestor(commits: GitGraphCommits, ancestor: number, row: number): boolean {
	if (ancestor === row) return true;
	if (ancestor < row || row < 0) return false;
	return distanceBetween(commits, ancestor, row).ahead.length === 0;
}

/** The commits that none of the others would lead to any more, were these tips not there. */
export function onlyReachedFrom(
	commits: GitGraphCommits,
	tips: readonly number[],
	others: readonly number[],
): readonly number[] {
	const reached = reachedFrom(commits, tips);
	const kept = reachedFrom(commits, others);
	const rows: number[] = [];
	for (let row = 0; row < commits.count; row += 1) {
		if (reached[row] === 1 && kept[row] === 0) rows.push(row);
	}
	return rows;
}

/** The first parents of a commit from itself on, at most `limit`, as rows. */
export function firstParentsOf(
	{ parentStarts, parents }: GitGraphCommits,
	row: number,
	limit: number,
): readonly number[] {
	const rows: number[] = [];
	let at = row;
	while (at !== NO_ROW && rows.length < limit) {
		rows.push(at);
		const start = parentStarts[at] ?? 0;
		at = start < (parentStarts[at + 1] ?? 0) ? (parents[start] ?? NO_ROW) : NO_ROW;
	}
	return rows;
}
