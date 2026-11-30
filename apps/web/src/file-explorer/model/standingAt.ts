import {
	type FileEntry,
	type FilePathRules,
	type FileResult,
	type FileTreePort,
	filePathBatches,
	filePathKey,
} from '../../file-session';

/** What stands at each of these paths, by its key. */
export async function standingAt(
	tree: FileTreePort,
	paths: readonly string[],
	rules: FilePathRules,
	signal: AbortSignal,
): Promise<FileResult<ReadonlyMap<string, FileEntry>>> {
	const standing = new Map<string, FileEntry>();
	for (const batch of filePathBatches(paths)) {
		const result = await tree.stat(batch, signal);
		if (result.kind === 'error') return result;
		for (const item of result.value) {
			if (item.kind === 'entry') standing.set(filePathKey(item.path, rules), item.entry);
		}
	}
	return { kind: 'ok', value: standing };
}
