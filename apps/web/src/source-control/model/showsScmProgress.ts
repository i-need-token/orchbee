import type { ScmRepositoryState } from './ScmWorkspace';

/** The changes that show in the rows as they ran, which VS Code shows no progress of. */
const OPTIMISTIC_CHANGES: ReadonlySet<string> = new Set(['clean', 'discard', 'stage', 'unstage']);

/** Whether a repository shows VS Code's progress: a change of it runs, or its status is read. */
export function showsScmProgress({ loading, optimistic, summary }: ScmRepositoryState): boolean {
	if (summary.busy !== null && !OPTIMISTIC_CHANGES.has(summary.busy)) return true;
	return loading && !optimistic;
}
