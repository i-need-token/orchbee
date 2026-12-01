/** The last segment of a path. */
export function scmNameOf(path: string, separator: string): string {
	return path.slice(path.lastIndexOf(separator) + 1);
}
