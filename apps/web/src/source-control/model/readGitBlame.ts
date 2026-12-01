import type { FileResult, GitBlameCommit, GitBlameRange, GitPort } from '../../file-session';

/** Where each line of a file comes from, as one commit holds the file. */
export interface GitBlame {
	/** The commits its ranges name, by their object names. */
	readonly commits: ReadonlyMap<string, GitBlameCommit>;
	readonly ranges: readonly GitBlameRange[];
}

/** The commit that last changed each line of a file as `commit` holds it. */
export async function readGitBlame(
	git: GitPort,
	file: { readonly commit: string; readonly path: string; readonly repository: string },
	signal: AbortSignal,
): Promise<FileResult<GitBlame>> {
	const commits = new Map<string, GitBlameCommit>();
	const ranges: GitBlameRange[] = [];
	let cursor: string | undefined;
	for (;;) {
		const page = await git.blame({ ...file, cursor }, signal);
		if (page.kind === 'error') return page;
		for (const commit of page.value.commits) commits.set(commit.commit, commit);
		ranges.push(...page.value.ranges);
		if (page.value.cursor === null) return { kind: 'ok', value: { commits, ranges } };
		cursor = page.value.cursor;
	}
}
