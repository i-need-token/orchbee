import type { ProjectWorkspaceState, WorkbenchWorkspace } from '../../project-workspace';

type NavigationState = Pick<
	ProjectWorkspaceState,
	'activeLocation' | 'sidebarScope' | 'workspaces'
>;

/** Where a new Workspace starts: beside a Workspace, null for none, and in a Project, null for none. */
export interface NewWorkspaceSource {
	readonly projectId: string | null;
	readonly workspaceId: string | null;
}

function activeWorkspace({
	activeLocation,
	workspaces,
}: NavigationState): WorkbenchWorkspace | undefined {
	return activeLocation.kind === 'workspace'
		? workspaces.find(({ id }) => id === activeLocation.workspaceId)
		: undefined;
}

/**
 * Where work starts when nothing names a place: from the active Workspace and in its Project, except
 * where the list shows one Project, or the Workspaces in none, that the active one is not among. It
 * then starts from the first there, so that what is made shows in the list the person looks at.
 */
export function newWorkspaceSource(state: NavigationState): NewWorkspaceSource {
	const active = activeWorkspace(state);
	const { sidebarScope, workspaces } = state;
	if (sidebarScope.kind !== 'all') {
		const projectId = sidebarScope.kind === 'project' ? sidebarScope.projectId : null;
		if (active === undefined || active.projectId !== projectId) {
			const first = workspaces.find((workspace) => workspace.projectId === projectId) ?? active;
			return { projectId, workspaceId: first?.id ?? null };
		}
	}
	return { projectId: active?.projectId ?? null, workspaceId: active?.id ?? null };
}

/**
 * The Workspace from which a Project's own commands start work: the active one where it is in the
 * Project, else its first; null for a Project without any.
 */
export function projectWorkSource(state: NavigationState, projectId: string): string | null {
	const active = activeWorkspace(state);
	return active?.projectId === projectId
		? active.id
		: (state.workspaces.find((workspace) => workspace.projectId === projectId)?.id ?? null);
}
