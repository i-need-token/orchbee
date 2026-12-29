import type { SourceControlState } from './SourceControlModel';

/** When Source Control says that it is busy: at once, once that takes long, or not at all. */
type ScmProgress = 'late' | 'none' | 'now';

/** The changes that show in the rows as they ran, which VS Code shows no progress of. */
const OPTIMISTIC_CHANGES: ReadonlySet<string> = new Set(['clean', 'discard', 'stage', 'unstage']);

/**
 * VS Code's progress of the repositories: a change of one runs, or its status is read. A status read
 * again behind the rows of the last one says so only once it takes long, so that nothing flashes as
 * the view shows again.
 */
export function scmProgress({
	activity,
	repositories,
	workspace,
}: Pick<SourceControlState, 'activity' | 'repositories' | 'workspace'>): ScmProgress {
	if (activity.size > 0) return 'now';
	// What ran before records were lost says nothing of now.
	if (workspace.outdated) return 'none';
	const runs = repositories.some(
		({ summary: { busy } }) => busy !== null && !OPTIMISTIC_CHANGES.has(busy),
	);
	if (runs) return 'now';
	const read = repositories.filter(({ loading, optimistic }) => loading && !optimistic);
	if (read.some(({ groups }) => groups === null)) return 'now';
	return read.length > 0 ? 'late' : 'none';
}
