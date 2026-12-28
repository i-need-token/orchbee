export {
	createProjectWorkspaceState,
	findWorkbenchWorkspace,
	heldSidebarScope,
	listDockedAreaContexts,
	listWorkspaceAreaContexts,
	listWorkspaceDockedContexts,
	offersRecentsScope,
	sameSidebarScope,
	scopeHoldingActiveWorkspace,
	transitionProjectWorkspace,
	workspaceHoldsArea,
} from './project-workspace-state';
export { deriveProjectNameFromPath } from './deriveProjectNameFromPath';
export type {
	ProjectWorkspaceEvent,
	ProjectWorkspaceState,
	ProjectWorkspaceTransition,
	WorkbenchActiveLocation,
	WorkbenchDockedArea,
	WorkbenchProject,
	WorkbenchSidebarScope,
	WorkbenchWorkspace,
} from './project-workspace-state';
