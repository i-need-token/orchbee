import type { ProjectWorkspaceState, WorkbenchSidebarScope } from '../../../../project-workspace';

/** The group of Workspaces in no Project, among groups that go by their Projects' IDs. */
export const RECENTS_GROUP_KEY = 'ungrouped';

/** The one group the list shows; null while it shows them all. */
export function sidebarGroupKey(scope: WorkbenchSidebarScope): string | null {
	switch (scope.kind) {
		case 'all':
			return null;
		case 'project':
			return scope.projectId;
		case 'recents':
			return RECENTS_GROUP_KEY;
	}
}

/** `state` with only the Projects and Workspaces the list shows. */
export function listedNavigation(state: ProjectWorkspaceState): ProjectWorkspaceState {
	const { projects, sidebarScope, workspaces } = state;
	if (sidebarScope.kind === 'all') return state;
	const listed = sidebarScope.kind === 'project' ? sidebarScope.projectId : null;
	return {
		...state,
		projects: projects.filter(({ id }) => id === listed),
		workspaces: workspaces.filter(({ projectId }) => projectId === listed),
	};
}
