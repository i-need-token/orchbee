import type { ScmRepositoryState } from './ScmWorkspace';

/**
 * Source Control's pending changes: every change of every repository it lists, those closed in the
 * Workspace left out, added up as VS Code's `scm.countBadge` and `git.countBadge` do by default, with
 * the counts that a change run here leaves until a status read after it. Untracked files count with
 * Changes.
 */
export function sourceControlCount(
	repositories: readonly ScmRepositoryState[],
	closed: ReadonlySet<string>,
): number {
	let count = 0;
	for (const { summary } of repositories) {
		if (closed.has(summary.repository)) continue;
		const { counts } = summary;
		count += counts.merge + counts.index + counts.workingTree + counts.untracked;
	}
	return count;
}
