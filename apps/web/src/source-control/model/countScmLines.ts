import type { GitLineCount, GitPort, GitRepositorySummary } from '../../file-session';
import type { ScmGroupId } from './scm-resource';

/** What each change of a repository adds and removes, by its path, in the groups Git counts. */
export type ScmLineCounts = Readonly<
	Record<Exclude<ScmGroupId, 'merge'>, ReadonlyMap<string, GitLineCount>>
>;

/** Counts the lines of each group that lists a change; a group whose count fails has none. */
export async function countScmLines(
	git: Pick<GitPort, 'lineCounts'>,
	{ counts, repository }: GitRepositorySummary,
	signal: AbortSignal,
): Promise<ScmLineCounts> {
	const count = async (
		changes: number,
		staged: boolean,
	): Promise<ReadonlyMap<string, GitLineCount>> => {
		const result = changes === 0 ? null : await git.lineCounts({ repository, staged }, signal);
		return new Map(result?.kind === 'ok' ? result.value.map((each) => [each.path, each]) : []);
	};
	const index = await count(counts.index, true);
	return { index, workingTree: await count(counts.untracked + counts.workingTree, false) };
}
