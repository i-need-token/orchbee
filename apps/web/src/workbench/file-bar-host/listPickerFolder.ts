import type { FileEntry, FilePicker, FileResult } from '../../file-session';

/** All of a folder's entries, as a picker lists any folder of the machine page by page. */
export async function listPickerFolder(
	picker: FilePicker,
	path: string,
	signal: AbortSignal,
): Promise<FileResult<readonly FileEntry[]>> {
	const entries: FileEntry[] = [];
	let cursor: string | null = null;
	do {
		const page = await picker.list(path, cursor, signal);
		if (page.kind === 'error') return page;
		entries.push(...page.value.entries);
		cursor = page.value.cursor;
	} while (cursor !== null);
	return { kind: 'ok', value: entries };
}
