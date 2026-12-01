import { isFilePathWithin, type FilePathRules } from '../../file-session';

/** Which of the searched folders a file lies in, by its place among them; -1 for none. */
export function textSearchFolderIndex(
	path: string,
	folders: readonly string[],
	rules: FilePathRules,
): number {
	return folders.findIndex((folder) => path === folder || isFilePathWithin(path, folder, rules));
}
