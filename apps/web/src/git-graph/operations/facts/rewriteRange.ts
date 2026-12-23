import { isAncestor } from '../../graph/graph-queries';
import { NO_ROW } from '../../graph/graph-rows';
import type { ReadHistory } from '../../model/shown-history';
import { parentRows, type GraphHead } from './graph-points';

/** The commits a change of older ones makes again: those from the branch's end down to the oldest. */
export interface RewriteRange {
	/** The commit before the oldest one; null where that is the first of the history. */
	readonly base: string | null;
	/** By name, the latest first. */
	readonly commits: readonly string[];
	readonly head: GraphHead;
	readonly kind: 'range';
}

/** Why commits cannot be changed where they are. */
type RewriteRefusal =
	/** The branch does not have them. */
	| 'elsewhere'
	/** A merge would have to be made again. */
	| 'merge'
	/** The history was not read, or is not on this machine, as far down. */
	| 'unread';

/**
 * What has to be made again to change commits of the branch checked out. Only commits in one line can
 * be: a merge among them has Git flatten it, which nobody asked for.
 */
export function rewriteRange(
	history: ReadHistory,
	head: GraphHead,
	chosen: readonly string[],
): RewriteRange | { readonly kind: 'refused'; readonly reason: RewriteRefusal } {
	const { graph, index } = history;
	const left = new Set(chosen.map((commit) => index.rowOf(commit)));
	for (const each of left) {
		if (!isAncestor(graph.commits, each, head.row)) return { kind: 'refused', reason: 'elsewhere' };
	}
	const commits: string[] = [];
	let row = head.row;
	while (left.size > 0) {
		const parents = parentRows(history, row);
		if (parents.length > 1) return { kind: 'refused', reason: 'merge' };
		commits.push(index.nameOf(row));
		left.delete(row);
		const [parent] = parents;
		if (parent === undefined) {
			// The oldest commit of a shallow clone only looks like the first one.
			return graph.shallow
				? { kind: 'refused', reason: 'unread' }
				: { base: null, commits, head, kind: 'range' };
		}
		if (parent === NO_ROW) return { kind: 'refused', reason: 'unread' };
		row = parent;
	}
	return { base: index.nameOf(row), commits, head, kind: 'range' };
}
