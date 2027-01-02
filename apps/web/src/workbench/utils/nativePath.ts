/**
 * A path as its machine's own programs write it, for a person to read: Git, and what Orchbee makes
 * from Git's answers, writes a Windows path with slashes.
 */
export function nativePath(path: string): string {
	return /^[A-Za-z]:\//u.test(path) ? path.replaceAll('/', '\\') : path;
}
