import type { FileResult, GitPort, GitRef, GitRemote } from '../../file-session';

/** Every reference of a repository, and its remotes. */
export interface GitRefs {
	readonly refs: readonly GitRef[];
	readonly remotes: readonly GitRemote[];
}

/**
 * Every reference of a repository as it is now, with its remotes; `details` tells each reference's
 * commit as well and lists the newest commits' first.
 */
export async function readGitRefs(
	git: GitPort,
	{ details, repository }: { readonly details?: true; readonly repository: string },
	signal: AbortSignal,
): Promise<FileResult<GitRefs>> {
	const refs: GitRef[] = [];
	const remotes: GitRemote[] = [];
	let cursor: string | undefined;
	for (;;) {
		const page = await git.refs({ cursor, details, repository }, signal);
		if (page.kind === 'error') return page;
		refs.push(...page.value.refs);
		// The first page names every remote.
		if (cursor === undefined) remotes.push(...page.value.remotes);
		if (page.value.cursor === null) return { kind: 'ok', value: { refs, remotes } };
		cursor = page.value.cursor;
	}
}
