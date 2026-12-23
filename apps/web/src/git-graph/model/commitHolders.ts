import { descendantsOf } from '../graph/graph-queries';
import type { GraphReference } from './graphReferences';
import type { ReadHistory } from './shown-history';

/** Which branches and tags have a commit. */
export interface CommitHolders {
	/** The branches that do, the one checked out first; a remote one only where no local one stands for it. */
	readonly branches: readonly GraphReference[];
	/** The oldest tag that does; null for none. */
	readonly firstTag: GraphReference | null;
	/** What the repository's main branch is called, where it lacks the commit; null otherwise. */
	readonly missingIn: string | null;
}

/** Finds the branches and tags that lead to a commit. */
export function commitHolders(
	{ graph, index, references }: ReadHistory,
	commit: string,
): CommitHolders {
	const { all, current, main } = references;
	const found = descendantsOf(graph.commits, index.rowOf(commit));
	const holders = all.filter((reference) => found[index.rowOf(reference.commit)] === 1);
	const mainNames = new Set(main.map(({ name }) => name));
	const local = holders.filter(({ kind }) => kind === 'branch');
	const stoodFor = new Set(local.flatMap(({ local: name, upstream }) => [name, upstream]));
	const remote = holders.filter(
		({ kind, local: name, name: whole }) =>
			kind === 'remote-branch' && !stoodFor.has(name) && !stoodFor.has(whole),
	);
	const rank = ({ kind, name }: GraphReference): number => {
		if (name === current?.name) return 0;
		if (mainNames.has(name)) return 1;
		return kind === 'branch' ? 2 : 3;
	};
	return {
		branches: [...local, ...remote].sort(
			(one, other) => rank(one) - rank(other) || other.timeMs - one.timeMs,
		),
		firstTag:
			holders
				.filter(({ kind }) => kind === 'tag')
				.sort((one, other) => one.timeMs - other.timeMs)[0] ?? null,
		missingIn: holders.some(({ name }) => mainNames.has(name)) ? null : (main[0]?.local ?? null),
	};
}
