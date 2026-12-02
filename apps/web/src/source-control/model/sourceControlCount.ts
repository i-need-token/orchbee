import type { GitSummary } from '../../file-session';

/**
 * Source Control's pending changes: every change of every displayed repository, added up as VS
 * Code's `scm.countBadge` and `git.countBadge` do by default. Untracked files count with Changes.
 */
export function sourceControlCount(summary: GitSummary): number {
	let count = 0;
	for (const { counts } of summary.repositories) {
		count += counts.merge + counts.index + counts.workingTree + counts.untracked;
	}
	return count;
}
