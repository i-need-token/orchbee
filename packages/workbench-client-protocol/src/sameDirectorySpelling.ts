/** The Worktree directory association rule the native Clients follow, so every Client agrees. */

function lowerAscii(value: string): string {
	return value.replace(/[A-Z]/gu, (letter) => letter.toLowerCase());
}

function windowsSpelling(path: string): string {
	return lowerAscii(path.replaceAll('\\', '/').replace(/\/+$/u, ''));
}

/**
 * Whether two directory spellings name the same Worktree directory under the association rule.
 * POSIX spellings compare exactly, because a volume may be case sensitive. Windows spellings may
 * differ only in separators, trailing separators and ASCII case. A POSIX spelling never equals a
 * Windows one. Mirrors `same_directory_spelling` in the Rust Workbench protocol.
 */
export function sameDirectorySpelling(left: string, right: string): boolean {
	if (left.startsWith('/') || right.startsWith('/')) return left === right;
	return windowsSpelling(left) === windowsSpelling(right);
}
