import type { FilePathRules } from '../../file-session';

/** A path typed in Quick Open, as the Workspace's machine names it. */
export interface QuickOpenTypedPath {
	/** Typed whole, rather than below the root. */
	readonly absolute: boolean;
	readonly path: string;
}

const WINDOWS_DRIVE = /^[A-Za-z]:[\\/]/u;

/** The segments below a path's start, with `.` and empty ones dropped and `..` taking one away. */
function resolvedSegments(segments: readonly string[]): string[] {
	const resolved: string[] = [];
	for (const segment of segments) {
		if (segment === '' || segment === '.') continue;
		if (segment === '..') resolved.pop();
		else resolved.push(segment);
	}
	return resolved;
}

/**
 * The file a path typed in Quick Open names, as VS Code finds it: an absolute path as it stands, and
 * any other below the root, `..` going up, as VS Code joins it to each folder of the workspace.
 * The path comes back in the machine's own form, which its file session takes: absolute, with the
 * machine's separator, and without empty, `.` or `..` segments. Windows takes `/` as well as `\`.
 * Null where the text names no file the session could state: a root, a UNC path, a Windows path
 * that names no drive, or a relative one where there is no root.
 */
export function resolveQuickOpenPath(
	typed: string,
	rules: FilePathRules,
	root: string | null,
): QuickOpenTypedPath | null {
	if (rules.os === 'windows') {
		if (WINDOWS_DRIVE.test(typed)) {
			const drive = typed.slice(0, 2).toUpperCase();
			const segments = resolvedSegments(typed.slice(3).split(/[\\/]/u));
			return segments.length === 0
				? null
				: { absolute: true, path: `${drive}\\${segments.join('\\')}` };
		}
		// A UNC path, one rooted on no drive, and one on a drive's current folder.
		if (/^[\\/]|^[A-Za-z]:/u.test(typed) || root === null || !WINDOWS_DRIVE.test(root)) {
			return null;
		}
		const segments = resolvedSegments([...root.slice(3).split('\\'), ...typed.split(/[\\/]/u)]);
		return segments.length === 0
			? null
			: { absolute: false, path: `${root.slice(0, 2)}\\${segments.join('\\')}` };
	}
	const absolute = typed.startsWith('/');
	if (!absolute && (root === null || !root.startsWith('/'))) return null;
	const segments = resolvedSegments(
		absolute ? typed.split('/') : [...(root ?? '').split('/'), ...typed.split('/')],
	);
	return segments.length === 0 ? null : { absolute, path: `/${segments.join('/')}` };
}
