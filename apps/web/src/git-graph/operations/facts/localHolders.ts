import { descendantsOf } from '../../graph/graph-queries';
import { reachedFrom } from '../../graph/graph-rows';
import type { GraphReference } from '../../model/graphReferences';
import type { ReadHistory } from '../../model/shown-history';

/** The other branches here that have commits which one of them is about to make again. */
export interface LocalHolders {
	/** Whether they have every one of the commits. */
	readonly all: boolean;
	readonly branches: readonly GraphReference[];
}

/** Null where no other branch here has any of these commits, given the latest first. */
export function localHolders(
	{ graph, index, references }: ReadHistory,
	branch: GraphReference,
	commits: readonly string[],
): LocalHolders | null {
	const others = references.all.filter(
		({ kind, name }) => kind === 'branch' && name !== branch.name,
	);
	const reached = reachedFrom(
		graph.commits,
		others.map(({ commit }) => index.rowOf(commit)),
	);
	const had = commits.map((commit) => index.rowOf(commit)).filter((row) => reached[row] === 1);
	const lowest = had.at(-1);
	if (lowest === undefined) return null;
	// Whoever has a later one of them has the earliest that any of them has.
	const has = descendantsOf(graph.commits, lowest);
	return {
		all: had.length === commits.length,
		branches: others.filter(({ commit }) => has[index.rowOf(commit)] === 1),
	};
}
