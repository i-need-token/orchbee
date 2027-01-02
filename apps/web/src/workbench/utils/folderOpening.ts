import { sameDirectorySpelling } from '@orchbee/workbench-client-protocol';

import type { ProjectWorkspaceState, WorkbenchPlace } from '../../project-workspace';

/** What opening a folder does: it goes to a Workspace, or makes one in a Project, null for none. */
type FolderOpening =
	| { readonly kind: 'create'; readonly projectId: string | null }
	| { readonly kind: 'enter'; readonly workspaceId: string };

/**
 * What opening the folder at `place` does, in the Project that asks for it, null for none.
 *
 * It goes to the Workspace that stands there already, the active one first: a second row of the same
 * name looks like a mistake, and New Workspace makes one beside it on purpose. Else the folder opens
 * in a Workspace of the Project that asked, or of none, since a Project is only ever made by someone
 * who names one.
 */
export function folderOpening(
	{ activeLocation, workspaces }: Pick<ProjectWorkspaceState, 'activeLocation' | 'workspaces'>,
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
	return opened === undefined
		? { kind: 'create', projectId }
		: { kind: 'enter', workspaceId: opened.id };
}
