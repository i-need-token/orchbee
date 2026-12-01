import type { FileResult, GitLogCommit, GitPort } from '../../file-session';

/** What a repository's log says of one commit, with how much it changed. */
export async function readScmCommit(
	git: GitPort,
	{ commit, repository }: { readonly commit: string; readonly repository: string },
	signal: AbortSignal,
): Promise<FileResult<GitLogCommit>> {
	const request = { limit: 1, repository, revisions: [commit], statistics: true };
	const page = await git.log(request, signal);
	if (page.kind === 'error') return page;
	const [found] = page.value.commits;
	return found === undefined
		? { error: { code: 'not-found' }, kind: 'error' }
		: { kind: 'ok', value: found };
}
