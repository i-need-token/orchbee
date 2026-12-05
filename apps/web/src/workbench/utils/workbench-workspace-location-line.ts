import type { WorkbenchWorkspaceLocation } from '../types/workbench-workspace-location';

/** What a Workspace's second line names of where it stands. */
export interface WorkbenchWorkspaceLocationLine {
	readonly kind: 'branch' | 'folder';
	readonly text: string;
}

/** A path's final folder, so `~/code/orchbee` reads `orchbee` and `~` stays `~`. */
export function workbenchFolderName(path: string): string {
	const parts = path.split(/[/\\]/u).filter((part) => part !== '');
	return parts.at(-1) ?? path;
}

/** The branch, otherwise the directory's own folder name, or `~` for home; null while neither is known. */
export function workbenchWorkspaceLocationLine(
	location: Pick<WorkbenchWorkspaceLocation, 'folder' | 'git'>,
): WorkbenchWorkspaceLocationLine | null {
	const branch = location.git?.branch ?? null;
	if (branch !== null) return { kind: 'branch', text: branch };
	return location.folder === null
		? null
		: { kind: 'folder', text: workbenchFolderName(location.folder) };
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
	return location?.line?.kind === 'branch' && location.line.text.trim() === name.trim()
		? location.folderName
		: (location?.line?.text ?? null);
}
