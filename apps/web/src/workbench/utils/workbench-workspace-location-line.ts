import type { WorkbenchWorkspaceLocation } from '../types/workbench-workspace-location';

/** What a Workspace's second line names of where it stands. */
export interface WorkbenchWorkspaceLocationLine {
	/** The branch there, with `repositories` the one they share; absent without one. */
	readonly branch?: string | undefined;
	readonly kind: 'branch' | 'folder' | 'repositories';
	readonly text: string;
}

const BETWEEN = ' · ';

/** A path's final folder, so `~/code/orchbee` reads `orchbee` and `~` stays `~`. */
export function workbenchFolderName(path: string): string {
	const parts = path.split(/[/\\]/u).filter((part) => part !== '');
	return parts.at(-1) ?? path;
}

/**
 * The repositories whose worktrees the directory holds, each with its branch where they differ;
 * otherwise the branch, otherwise the directory's own folder name, or `~` for home; null while none
 * is known.
 */
export function workbenchWorkspaceLocationLine(
	location: Pick<WorkbenchWorkspaceLocation, 'folder' | 'git'>,
): WorkbenchWorkspaceLocationLine | null {
	const branch = location.git?.branch ?? null;
	const repositories = location.git?.repositories;
	if (repositories !== undefined) {
		return branch === null
			? {
					kind: 'repositories',
					text: repositories
						.map(({ branch: own, name }) => (own === null ? name : `${name}: ${own}`))
						.join(BETWEEN),
				}
			: { branch, kind: 'repositories', text: repositories.map(({ name }) => name).join(BETWEEN) };
	}
	if (branch !== null) return { branch, kind: 'branch', text: branch };
	return location.folder === null
		? null
		: { kind: 'folder', text: workbenchFolderName(location.folder) };
}

/**
 * A Workspace's second line under its name: before several repositories the branch they share, unless
 * the name says it already.
 */
export function workbenchWorkspaceLineUnderName(
	{ branch, kind, text }: WorkbenchWorkspaceLocationLine,
	name: string,
): string {
	return kind === 'repositories' && branch !== undefined && branch.trim() !== name.trim()
		? `${branch}${BETWEEN}${text}`
		: text;
}

/**
 * What follows a Workspace's name about where it stands: its line, save a branch named as the
 * Workspace is, which gives way to the folder name so the name is not said twice.
 */
export function workbenchWorkspaceLineBesideName(
	location:
		| {
				readonly folderName: string | null;
				readonly line: WorkbenchWorkspaceLocationLine | null;
		  }
		| undefined,
	name: string,
): string | null {
	const line = location?.line ?? null;
	if (location === undefined || line === null) return null;
	return line.kind === 'branch' && line.text.trim() === name.trim()
		? location.folderName
		: workbenchWorkspaceLineUnderName(line, name);
}
