import { compareFilePaths, fileNameComparer } from '../../file-session';

const compareNames = fileNameComparer();

/** The order of the Search view's files, VS Code's `comparePaths`. */
export function compareSearchPaths(one: string, other: string, separator: string): number {
	return compareFilePaths(one, other, separator, compareNames);
}
