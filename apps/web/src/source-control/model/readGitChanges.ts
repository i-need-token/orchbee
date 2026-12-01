import type { FileResult, GitCommitChange, GitPort } from '../../file-session';

/**
 * Every path that changed from a commit to a later one, or that one holds without an earlier one;
 * with a limit, at least that many of them while there are more.
 */
export async function readGitChanges(
	git: GitPort,
	range: { readonly from: string | null; readonly repository: string; readonly to: string },
	signal: AbortSignal,
	limit = Infinity,
): Promise<FileResult<readonly GitCommitChange[]>> {
	const changes: GitCommitChange[] = [];
	let cursor: string | undefined;
	for (;;) {
		const page = await git.changes({ ...range, cursor }, signal);
		if (page.kind === 'error') return page;
		changes.push(...page.value.changes);
		if (page.value.cursor === null || changes.length >= limit)
			return { kind: 'ok', value: changes };
		cursor = page.value.cursor;
	}
}
