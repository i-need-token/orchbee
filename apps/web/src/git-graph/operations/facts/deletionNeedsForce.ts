import { reachedFrom } from '../../graph/graph-rows';
import type { ReadHistory } from '../../model/shown-history';
import { upstreamOf, type NamedPoint } from './graph-points';

/** Whether Git refuses to delete a branch unless told to: it has commits that its remote one lacks. */
export function deletionNeedsForce(history: ReadHistory, { reference, row }: NamedPoint): boolean {
	const { graph, index } = history;
	// Without a remote branch, Git looks at what is checked out.
	const asked = upstreamOf(history, reference)?.commit ?? graph.head.commit;
	return asked === null || reachedFrom(graph.commits, [index.rowOf(asked)])[row] !== 1;
}
