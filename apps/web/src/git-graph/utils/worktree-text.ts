import type { GitRepositorySummary, GitWorktree } from '../../file-session';

/** How many files changed in a working tree; one that is changed twice counts for both. */
export function changesCounted(counts: GitRepositorySummary['counts'] | null | undefined): number {
	if (counts === null || counts === undefined) return 0;
	return counts.index + counts.merge + counts.untracked + counts.workingTree;
}

/** The last part of a folder's path, whichever machine's it is. */
export function folderName(path: string): string {
	return (
		path
			.split(/[\\/]/u)
			.filter((part) => part !== '')
			.at(-1) ?? path
	);
}

/** What people know a working tree by: its branch, or its folder while it has none. */
export function worktreeName({ branch, path }: Pick<GitWorktree, 'branch' | 'path'>): string {
	return branch === null ? folderName(path) : branch.replace('refs/heads/', '');
}
