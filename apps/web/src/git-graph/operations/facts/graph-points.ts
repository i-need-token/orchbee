import { NO_ROW } from '../../graph/graph-rows';
import type { GraphReference } from '../../model/graphReferences';
import type { ReadHistory } from '../../model/shown-history';

/** What an act is about: a commit, and the branch or tag it was chosen by if it was one. */
export interface GraphPoint {
	readonly commit: string;
	readonly reference: GraphReference | null;
	/** Its row in the history as it was read. */
	readonly row: number;
}

/** A branch or tag, and the commit it is at. */
export interface NamedPoint extends GraphPoint {
	readonly reference: GraphReference;
}

/** The branch checked out, and the commit it is at. */
export type GraphHead = NamedPoint;

export function commitPoint({ index }: ReadHistory, commit: string): GraphPoint | null {
	const row = index.rowOf(commit);
	return row === NO_ROW ? null : { commit, reference: null, row };
}

export function referencePoint(
	{ index, references }: ReadHistory,
	name: string,
): NamedPoint | null {
	const reference = references.byName.get(name);
	if (reference === undefined) return null;
	const row = index.rowOf(reference.commit);
	return row === NO_ROW ? null : { commit: reference.commit, reference, row };
}

/** Where the branch checked out is; null while none is. */
export function headPoint({ graph, index, references }: ReadHistory): GraphHead | null {
	const { current } = references;
	const { commit } = graph.head;
	if (current === null || commit === null) return null;
	const row = index.rowOf(commit);
	return row === NO_ROW ? null : { commit, reference: current, row };
}

/**
 * What Git is asked to act on: a branch or tag by the name people know, so that it writes that one in
 * the messages it makes, unless something else has the same.
 */
export function revisionOf({ references }: ReadHistory, { commit, reference }: GraphPoint): string {
	if (reference === null) return commit;
	const { name, short } = reference;
	return references.all.some((other) => other.short === short && other.name !== name)
		? name
		: short;
}

/** The remote a branch or tag goes to unless it says another: `origin`, or else the first. */
export function usualRemote({ graph }: ReadHistory): string | null {
	const { remotes } = graph;
	return (remotes.find(({ name }) => name === 'origin') ?? remotes[0])?.name ?? null;
}

/** The remote branch a branch follows; null for none, or for one that is gone. */
export function upstreamOf(
	{ references }: ReadHistory,
	{ upstream }: Pick<GraphReference, 'upstream'>,
): GraphReference | null {
	return upstream === null ? null : (references.byName.get(upstream) ?? null);
}

/** The rows of a commit's parents, first parent first. */
export function parentRows({ graph }: ReadHistory, row: number): readonly number[] {
	const { parentStarts, parents } = graph.commits;
	return [...parents.subarray(parentStarts[row] ?? 0, parentStarts[row + 1] ?? 0)];
}
