import type { FileResult, GitPort, GitStash } from '../../file-session';

/** Every stash of a repository as it is now, the latest first. */
export async function readGitStashes(
	git: GitPort,
	repository: string,
	signal: AbortSignal,
): Promise<FileResult<readonly GitStash[]>> {
	const stashes: GitStash[] = [];
	let cursor: string | undefined;
	for (;;) {
		const page = await git.stashes({ cursor, repository }, signal);
		if (page.kind === 'error') return page;
		stashes.push(...page.value.stashes);
		if (page.value.cursor === null) return { kind: 'ok', value: stashes };
		cursor = page.value.cursor;
	}
}
