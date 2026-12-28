import type { FileWorkspaceSession } from '../../file-session';

/**
 * The file a link opens and its size in bytes, with whether the link's grant admits it past the
 * Workspace's boundary; or the File Bar's code for why no path is one.
 */
type LinkFile =
	| {
			readonly granted: boolean;
			readonly kind: 'file';
			readonly path: string;
			readonly size: number;
	  }
	| { readonly code: string; readonly kind: 'missed' };

/**
 * The first of `paths` that is a file, or a symbolic link to one, in their order. A path past the
 * Workspace's boundary is looked up only now, by the grant the click on the link gives, as a pick in
 * Quick Open gives one: a folder or a missing path is granted nothing, and the file found stays
 * granted for the caller to release. A folder resolves the link too. Stop there so that a fallback
 * with the same name cannot open a different file. No grant or preview belongs to a folder. Without
 * `beyond`, as where nobody asked for the file, a path past the boundary is no file.
 */
export async function findLinkFile(
	session: FileWorkspaceSession,
	paths: readonly string[],
	signal: AbortSignal,
	beyond = true,
): Promise<LinkFile> {
	const stated = await session.tree.stat(paths, signal);
	if (stated.kind === 'error') return { code: stated.error.code, kind: 'missed' };
	let missed: string | null = null;
	for (const item of stated.value) {
		if (signal.aborted) break;
		if (item.kind === 'entry') {
			const { size, type } = item.entry;
			if (type === 'file') return { granted: false, kind: 'file', path: item.path, size };
			if (type === 'directory') return { code: 'is-directory', kind: 'missed' };
			missed ??= 'not-file';
		} else if (item.error.code === 'is-directory') {
			return { code: 'is-directory', kind: 'missed' };
		} else if (item.error.code === 'outside-scope' && beyond) {
			const granted = await session.grants.grant(item.path, 'terminal-link', signal);
			if (granted.kind === 'ok') {
				if (granted.value?.type === 'file') {
					return { granted: true, kind: 'file', path: item.path, size: granted.value.size };
				}
				// A device or a pipe: the machine grants what is no folder, but no tab shows it.
				session.grants.ungrant([item.path]);
				missed ??= 'not-file';
			} else if (granted.error.code === 'is-directory') {
				return { code: 'is-directory', kind: 'missed' };
			} else if (granted.error.code !== 'not-found') {
				missed ??= granted.error.code;
			}
		} else if (item.error.code !== 'not-found') {
			missed ??= item.error.code;
		}
	}
	return { code: missed ?? 'not-found', kind: 'missed' };
}
