import type { GraphReference } from '../../model/graphReferences';
import type { ReadHistory } from '../../model/shown-history';

/** The branches that can move to a commit while nothing has them checked out. */
export function movableBranches(
	{ references }: ReadHistory,
	to: string,
): readonly GraphReference[] {
	return references.all.filter(
		({ commit, kind, worktree }) => kind === 'branch' && worktree === null && commit !== to,
	);
}
