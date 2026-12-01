import type { FileResource } from '../../file-session';

/**
 * Whether a path Search shows stands for a new file, which no file holds yet: the name its tab is
 * numbered by, in no folder, where a file's path has at least its root.
 */
export function isNewFilePath(path: string): boolean {
	return !/[/\\]/u.test(path);
}

/** What opens a file Search found, by the open Action's names: the file, or the tab of a new file. */
export function foundFileToOpen(
	resource: FileResource,
): { readonly resource: FileResource } | { readonly untitled: string } {
	return isNewFilePath(resource.path) ? { untitled: resource.path } : { resource };
}
