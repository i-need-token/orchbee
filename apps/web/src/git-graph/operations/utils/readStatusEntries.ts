import type { FileResult, GitPort, GitStatusEntry } from '../../../file-session';

/** Every changed file of one status, by the revision its summary names; it fails after a newer one. */
export async function readStatusEntries(
	git: Pick<GitPort, 'statusPage'>,
	repository: string,
	revision: number,
	signal: AbortSignal,
): Promise<FileResult<readonly GitStatusEntry[]>> {
	const entries: GitStatusEntry[] = [];
	let cursor: string | undefined;
	do {
		const page = await git.statusPage({ cursor, repository, revision }, signal);
		if (page.kind === 'error') return page;
		entries.push(...page.value.entries);
		cursor = page.value.cursor ?? undefined;
	} while (cursor !== undefined);
	return { kind: 'ok', value: entries };
}
