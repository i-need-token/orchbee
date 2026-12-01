import type { FileResource } from '../../file-session';
import type { FileChangeSide, FileTabInput } from '../file-tab-inputs';
import { fileTabFile, type FileTab } from './file-tabs';

/** What a Git group's list shows: each change's path and its modified side; null until it is read. */
interface ListedChanges {
	group(
		repository: string,
		group: 'index' | 'merge' | 'workingTree',
	):
		| readonly {
				readonly modified: FileChangeSide | null;
				readonly resource: FileResource;
		  }[]
		| null;
}

const NONE: ReadonlyMap<string, FileTab> = new Map();

/**
 * The tabs that hold unsaved edits of the files a list shows as they are in their folders, by the path
 * it lists each by: VS Code's multi-diff is unsaved while one of its files is, and its Save and Revert
 * File act on them. Empty for what is no such list.
 */
export function unsavedListedTabs(
	list: FileTabInput,
	tabs: readonly FileTab[],
	changes: ListedChanges | null,
): ReadonlyMap<string, FileTab> {
	if (list.kind !== 'multi-diff' || changes === null) return NONE;
	const holding = new Map<string, FileTab>();
	for (const tab of tabs) {
		// A search editor of a file holds its results, not the file's text.
		const file = tab.unsaved && tab.input.kind !== 'search-file' ? fileTabFile(tab.input) : null;
		if (file !== null) holding.set(file.resource.key, tab);
	}
	if (holding.size === 0) return NONE;
	const unsaved = new Map<string, FileTab>();
	for (const { modified, resource } of changes.group(list.repository, list.group) ?? []) {
		const tab = modified?.kind === 'file' ? holding.get(modified.resource.key) : undefined;
		if (tab !== undefined) unsaved.set(resource.path, tab);
	}
	return unsaved;
}
