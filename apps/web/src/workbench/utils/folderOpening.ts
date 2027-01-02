import { sameDirectorySpelling } from '@orchbee/workbench-client-protocol';

import {
	deriveProjectNameFromPath,
	type ProjectWorkspaceState,
	type WorkbenchPlace,
} from '../../project-workspace';

/** What opening a folder does: it goes to a Workspace, or makes one in a Project or in a new one. */
type FolderOpening =
	| { readonly kind: 'create'; readonly projectId: string }
	| { readonly kind: 'create-project' }
	| { readonly kind: 'enter'; readonly workspaceId: string };

/**
 * What opening the folder at `place` does, in the Project that asks for it, null for none.
 *
 * It goes to the Workspace that stands there already, the active one first: a second row of the same
 * name looks like a mistake, and Another Workspace in the Same Folder makes one on purpose. Else a
 * Project that asked takes the folder, and without one the folder gets a Project of its own, since
 * that is how people add what else they work on, which has nothing to do with the Project they stand
 * in. A Project of the folder's name that its last Workspace left empty is its own.
 */
export function folderOpening(
	{
		activeLocation,
		projects,
		workspaces,
	}: Pick<ProjectWorkspaceState, 'activeLocation' | 'projects' | 'workspaces'>,
	{ machine, path }: WorkbenchPlace,
	projectId: string | null,
): FolderOpening {
	const there = workspaces.filter(
		(workspace) =>
			(projectId === null || workspace.projectId === projectId) &&
			workspace.place !== undefined &&
			workspace.place.machine === machine &&
			sameDirectorySpelling(workspace.place.path, path),
	);
	const opened =
		there.find(
			({ id }) => activeLocation.kind === 'workspace' && activeLocation.workspaceId === id,
		) ?? there[0];
	if (opened !== undefined) return { kind: 'enter', workspaceId: opened.id };
	if (projectId !== null) return { kind: 'create', projectId };
	const name = deriveProjectNameFromPath(path);
	const left = projects.find(
		(project) =>
			project.name === name && workspaces.every((workspace) => workspace.projectId !== project.id),
	);
	return left === undefined ? { kind: 'create-project' } : { kind: 'create', projectId: left.id };
}
