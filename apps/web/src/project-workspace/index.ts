export {
	createProjectWorkspaceState,
	findWorkbenchWorkspace,
	listDockedAreaContexts,
	listWorkspaceAreaContexts,
	listWorkspaceDockedContexts,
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
	WorkbenchWorkspace,
} from './project-workspace-state';
