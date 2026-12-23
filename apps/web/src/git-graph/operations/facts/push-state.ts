import { distanceBetween } from '../../graph/graph-queries';
import { reachedFrom } from '../../graph/graph-rows';
import type { GraphReference } from '../../model/graphReferences';
import type { ReadHistory } from '../../model/shown-history';
import { upstreamOf, type GraphPoint, type NamedPoint } from './graph-points';

/** How a branch stands to the remote branch it follows. */
export type PushState =
	| {
			/** The commits only the branch has, by row, the latest first. */
			readonly ahead: readonly number[];
			/** The commits only the remote branch has. */
			readonly behind: readonly number[];
			readonly kind: 'followed';
			readonly upstream: GraphReference;
	  }
	| { readonly kind: 'unpublished' };

export function pushState(history: ReadHistory, { reference, row }: NamedPoint): PushState {
	const upstream = upstreamOf(history, reference);
	if (upstream === null) return { kind: 'unpublished' };
	const { ahead, behind } = distanceBetween(
		history.graph.commits,
		row,
		history.index.rowOf(upstream.commit),
	);
	return { ahead, behind, kind: 'followed', upstream };
}

/**
 * How many commits a push that stops at this one takes to the remote branch; null where it takes
 * none, or where that one has commits the branch lacks.
 */
export function pushedUpTo(
	{ distances }: ReadHistory,
	state: PushState,
	{ commit, row }: GraphPoint,
): number | null {
	if (state.kind === 'unpublished' || state.behind.length > 0 || !state.ahead.includes(row)) {
		return null;
	}
	return distances.between(commit, state.upstream.commit)?.ahead ?? null;
}

/** The commits among these that a remote has already, and which one. */
export interface SharedCommits {
	readonly count: number;
	/** Whether the branch's own remote one has any, where only a force push can replace them. */
	readonly pushed: boolean;
	readonly remote: string;
}

/** Null where no remote has any of them. */
export function sharedCommits(
	history: ReadHistory,
	branch: Pick<GraphReference, 'upstream'>,
	commits: readonly string[],
): SharedCommits | null {
	const { graph, index, references } = history;
	const rows = commits.map((commit) => index.rowOf(commit));
	const countOn = (branches: readonly GraphReference[]): number => {
		const tips = branches.map(({ commit }) => index.rowOf(commit));
		const reached = reachedFrom(graph.commits, tips);
		return rows.filter((row) => reached[row] === 1).length;
	};
	const upstream = upstreamOf(history, branch);
	const own = upstream !== null && countOn([upstream]) > 0 ? upstream.remote : null;
	return graph.remotes
		.map(({ name }) => ({
			count: countOn(references.all.filter(({ remote }) => remote === name)),
			pushed: name === own,
			remote: name,
		}))
		.filter(({ count }) => count > 0)
		.reduce<SharedCommits | null>((most, each) => {
			if (most === null || each.pushed) return each;
			return most.pushed || most.count >= each.count ? most : each;
		}, null);
}
