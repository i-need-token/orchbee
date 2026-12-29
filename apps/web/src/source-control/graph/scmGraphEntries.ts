import type { GitLogCommit } from '../../file-session';
import { layScmGraph, type ScmGraphColor, type ScmGraphRow } from './scm-graph-lanes';
import {
	scmGraphDecorations,
	type ScmGraphDecoration,
	type ScmGraphHead,
	type ScmGraphReference,
} from './scm-graph-references';
import type { ScmGraphEntry } from './scm-graph-tree';

/** A repository's history as far as it was loaded, and what of it the graph marks. */
interface ScmGraphHistory {
	readonly commits: readonly GitLogCommit[];
	/** The references it starts from. */
	readonly filter: readonly ScmGraphReference[];
	readonly head: ScmGraphHead;
	/** The best common ancestor of the current branch and its remote one. */
	readonly mergeBase: string | null;
	readonly repository: string;
}

/** The entries of a history, in the order and lanes VS Code's graph gives them. */
export function scmGraphEntries({
	commits,
	filter,
	head: { base, current, remote },
	mergeBase,
	repository,
}: ScmGraphHistory): readonly ScmGraphEntry[] {
	const colors = new Map<string, ScmGraphColor | null>();
	if (current !== null) {
		colors.set(current.id, 'current');
		if (remote !== null) colors.set(remote.id, 'remote');
		if (base !== null) colors.set(base.id, 'base');
	}
	for (const { id } of filter) if (!colors.has(id)) colors.set(id, null);
	const tip = (
		reference: ScmGraphReference | null,
	): { readonly commit: string; readonly id: string } | null => {
		if (reference === null || reference.commit === null) return null;
		return { commit: reference.commit, id: reference.id };
	};
	const shown = (reference: ScmGraphReference | null): boolean =>
		reference !== null && filter.some(({ id }) => id === reference.id);
	const rows = layScmGraph<ScmGraphDecoration>({
		base,
		colors,
		commits: commits.map(({ commit, parents, refs }) => ({
			id: commit,
			parents,
			references: scmGraphDecorations(commit, refs),
		})),
		current: tip(current),
		incoming: shown(remote),
		mergeBase,
		outgoing: shown(current),
		remote: tip(remote),
	});
	const commitsById = new Map(commits.map((commit) => [commit.commit, commit]));
	return rows.flatMap((row) =>
		entryOf(row, commitsById, { current, mergeBase, remote, repository }),
	);
}

function entryOf(
	row: ScmGraphRow<ScmGraphDecoration>,
	commits: ReadonlyMap<string, GitLogCommit>,
	{
		current,
		mergeBase,
		remote,
		repository,
	}: Pick<ScmGraphHead, 'current' | 'remote'> & Pick<ScmGraphHistory, 'mergeBase' | 'repository'>,
): readonly ScmGraphEntry[] {
	if (row.kind === 'commit' || row.kind === 'head') {
		const commit = commits.get(row.id);
		if (commit === undefined) return [];
		const comparison = { from: commit.parents[0] ?? null, to: commit.commit };
		return [{ commit, comparison, names: null, repository, row }];
	}
	const [from, to] = row.kind === 'incoming' ? [current, remote] : [remote, current];
	if (from === null || to === null || to.commit === null) return [];
	return [
		{
			commit: null,
			comparison: { from: mergeBase, to: to.commit },
			names: { from: from.name, to: to.name },
			repository,
			row,
		},
	];
}
