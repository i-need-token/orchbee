import { NO_ROW } from '../graph/graph-rows';
import type { ReadHistory } from '../model/shown-history';

/** How many commits made on one commit are told of. */
const MOST = 8;

/** The commits made on this one, the newest first. */
export function childrenShown({ graph, index }: ReadHistory, commit: string): readonly string[] {
	const { parentStarts, parents } = graph.commits;
	const row = index.rowOf(commit);
	const children: string[] = [];
	if (row === NO_ROW) return children;
	for (let child = 0; child < row && children.length < MOST; child += 1) {
		const end = parentStarts[child + 1] ?? 0;
		for (let at = parentStarts[child] ?? 0; at < end; at += 1) {
			if (parents[at] === row) children.push(index.nameOf(child));
		}
	}
	return children;
}
