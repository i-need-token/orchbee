/** The folder holding a file, relative to its repository; empty for a file at the root. */
export function scmRelativeFolder(path: string, repository: string, separator: string): string {
	const prefix = repository.endsWith(separator) ? repository : `${repository}${separator}`;
	const relative = path.startsWith(prefix) ? path.slice(prefix.length) : path;
	const end = relative.lastIndexOf(separator);
	return end < 0 ? '' : relative.slice(0, end);
}
