import type { GitGraphCommits } from '../../../file-session';
import { NO_ROW } from '../../graph/graph-rows';

const FIRST = 1;
const SECOND = 2;

/** The latest commit that both of two were made on, by row; -1 for histories that never meet. */
export function commonAncestor(
	{ count, parentStarts, parents }: GitGraphCommits,
	first: number,
	second: number,
): number {
	if (first < 0 || second < 0) return NO_ROW;
	const sides = new Uint8Array(count);
	sides[first] = FIRST;
	sides[second] = (sides[second] ?? 0) | SECOND;
	// Every row comes above its parents, so the first one both reach has none above it.
	for (let row = Math.min(first, second); row < count; row += 1) {
		const side = sides[row] ?? 0;
		if (side === (FIRST | SECOND)) return row;
		if (side === 0) continue;
		const end = parentStarts[row + 1] ?? 0;
		for (let at = parentStarts[row] ?? 0; at < end; at += 1) {
			const parent = parents[at] ?? NO_ROW;
			if (parent !== NO_ROW) sides[parent] = (sides[parent] ?? 0) | side;
		}
	}
	return NO_ROW;
}
