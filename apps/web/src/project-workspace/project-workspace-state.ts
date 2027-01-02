/** The primary Directory a Workspace records; its new terminals start where its first terminal stands, else here. */
interface WorkbenchDirectory {
	readonly id: string;
	readonly path: string;
}

/** A part of a Workspace's layout: one of its docked Areas, or a split of the space two parts share. */
export type WorkbenchDockedArea =
	| { readonly kind: 'tabs'; readonly terminalContextId: string }
	/** The Workspace's one File Bar, which this window shows or hides. */
	| { readonly kind: 'file-bar' }
	| {
			readonly first: WorkbenchDockedArea;
			readonly kind: 'split';
			/** Horizontal lays the two parts side by side, vertical one above the other. */
			readonly orientation: 'horizontal' | 'vertical';
			/** The first part's share of the space both take, above 0 and below 1. */
			readonly ratio: number;
			readonly second: WorkbenchDockedArea;
			readonly splitId: string;
	  };

/** A folder and the machine it is on, as one path names another folder on each machine. */
export interface WorkbenchPlace {
	/** The machine whose folder `path` is; absent for this computer. */
	readonly machine?: string | undefined;
	readonly path: string;
}

export interface WorkbenchWorkspace {
	/** Null while the Workspace records no folder, so no Tab can start in it. */
	readonly directory: WorkbenchDirectory | null;
	/**
	 * The Area of Tabs of its floating window, by its terminal context; absent while it has none, as
	 * where the authority lays Workspaces out in no Areas.
	 */
	readonly floatingTerminalContextId?: string | undefined;
	readonly id: string;
	/**
	 * Its docked Areas as the authority lays them out, whose first Area of Tabs is the one
	 * `terminalContextId` names; absent while that Area is its only one, with the File Bar beside it.
	 */
	readonly layout?: WorkbenchDockedArea | undefined;
	readonly name: string;
	/**
	 * Where it stands: its first terminal's directory while that differs from its primary Directory,
	 * else that one; absent where neither is known.
	 */
	readonly place?: WorkbenchPlace | undefined;
	readonly projectId: string | null;
	readonly terminalContextId: string;
}

/** The Areas of Tabs a part of a layout holds, from left to right and from top to bottom. */
export function listDockedAreaContexts(area: WorkbenchDockedArea): readonly string[] {
	switch (area.kind) {
		case 'tabs':
			return [area.terminalContextId];
		case 'file-bar':
			return [];
		case 'split':
			return [...listDockedAreaContexts(area.first), ...listDockedAreaContexts(area.second)];
	}
}

/** A Workspace's docked Areas of Tabs in their layout order; the first is `terminalContextId`. */
export function listWorkspaceDockedContexts(workspace: WorkbenchWorkspace): readonly string[] {
	return workspace.layout === undefined
		? [workspace.terminalContextId]
		: listDockedAreaContexts(workspace.layout);
}

/** Every Area of Tabs of a Workspace: the docked ones in their layout order, then the floating one. */
export function listWorkspaceAreaContexts(workspace: WorkbenchWorkspace): readonly string[] {
	const { floatingTerminalContextId: floating } = workspace;
	return [...listWorkspaceDockedContexts(workspace), ...(floating === undefined ? [] : [floating])];
}

/** Whether `terminalContextId` is one of the Workspace's Areas of Tabs, docked or floating. */
export function workspaceHoldsArea(
	workspace: WorkbenchWorkspace,
	terminalContextId: string,
): boolean {
	return listWorkspaceAreaContexts(workspace).includes(terminalContextId);
}

/** A folder one of a Project's Workspaces stands in, on the machine that Workspace runs on. */
interface WorkbenchProjectFolder extends WorkbenchPlace {
	/** The first Workspace that stands there, whose machine mark names the folder's machine. */
	readonly workspaceId: string;
}

export interface WorkbenchProject {
	/**
	 * Where the Project's Workspaces stand, in display order, each directory once on each machine.
	 */
	readonly folders: readonly WorkbenchProjectFolder[];
	readonly id: string;
	readonly name: string;
}

/**
 * Where this Client is. As in the TUI, the no-Workspace location holds no terminal context, and this
 * Client is there only while no Workspace exists.
 */
export type WorkbenchActiveLocation =
	| { readonly kind: 'no-workspace' }
	| {
			readonly kind: 'workspace';
			readonly workspaceId: string;
	  };

/** What the Sidebar lists: every Workspace, those in no Project, or one Project's. */
export type WorkbenchSidebarScope =
	| { readonly kind: 'all' }
	| { readonly kind: 'project'; readonly projectId: string }
	| { readonly kind: 'recents' };

export interface ProjectWorkspaceState {
	readonly activeLocation: WorkbenchActiveLocation;
	readonly expandedProjectIds: readonly string[];
	readonly projects: readonly WorkbenchProject[];
	/**
	 * Whether Recents, the group of Workspaces outside any Project, shows them. Like a Project, it
	 * opens when one of its Workspaces is activated or created here.
	 */
	readonly recentsExpanded: boolean;
	/** Where it lists only some Workspaces, it follows this Client to one it does not hold. */
	readonly sidebarScope: WorkbenchSidebarScope;
	readonly workspaces: readonly WorkbenchWorkspace[];
}

/** What this Client changes on its own: which location it shows, and which groups it lists and expands. */
export type ProjectWorkspaceEvent =
	| { readonly type: 'project-expansion-toggled'; readonly projectId: string }
	| { readonly type: 'recents-expansion-toggled' }
	| { readonly type: 'scope-chosen'; readonly scope: WorkbenchSidebarScope }
	| { readonly type: 'workspace-activated'; readonly workspaceId: string };

type ProjectWorkspaceRejection = 'project-not-found' | 'workspace-not-found';

export interface ProjectWorkspaceTransition {
	readonly outcome: 'applied' | 'rejected' | 'unchanged';
	readonly rejection: ProjectWorkspaceRejection | null;
	readonly state: ProjectWorkspaceState;
}

const EVERY_WORKSPACE: WorkbenchSidebarScope = { kind: 'all' };

export function createProjectWorkspaceState(): ProjectWorkspaceState {
	return {
		activeLocation: { kind: 'no-workspace' },
		expandedProjectIds: [],
		projects: [],
		recentsExpanded: true,
		sidebarScope: EVERY_WORKSPACE,
		workspaces: [],
	};
}

export function findWorkbenchWorkspace(
	state: ProjectWorkspaceState,
	workspaceId: string,
): WorkbenchWorkspace | undefined {
	return state.workspaces.find((workspace) => workspace.id === workspaceId);
}

export function transitionProjectWorkspace(
	state: ProjectWorkspaceState,
	event: ProjectWorkspaceEvent,
): ProjectWorkspaceTransition {
	const result = transition(state, event);
	assertProjectWorkspaceInvariants(result.state);
	return result;
}

function transition(
	state: ProjectWorkspaceState,
	event: ProjectWorkspaceEvent,
): ProjectWorkspaceTransition {
	switch (event.type) {
		case 'project-expansion-toggled':
			if (!hasProject(state, event.projectId)) return rejected(state, 'project-not-found');
			return applied({
				...state,
				expandedProjectIds: state.expandedProjectIds.includes(event.projectId)
					? state.expandedProjectIds.filter((id) => id !== event.projectId)
					: [...state.expandedProjectIds, event.projectId],
			});
		case 'recents-expansion-toggled':
			return applied({ ...state, recentsExpanded: !state.recentsExpanded });
		case 'scope-chosen':
			if (event.scope.kind === 'project' && !hasProject(state, event.scope.projectId))
				return rejected(state, 'project-not-found');
			return chooseScope(state, heldSidebarScope(event.scope, state));
		case 'workspace-activated':
			return activateWorkspace(state, event.workspaceId);
	}
}

function hasProject(state: ProjectWorkspaceState, projectId: string): boolean {
	return state.projects.some((project) => project.id === projectId);
}

function chooseScope(
	state: ProjectWorkspaceState,
	scope: WorkbenchSidebarScope,
): ProjectWorkspaceTransition {
	return sameSidebarScope(scope, state.sidebarScope)
		? unchanged(state)
		: applied({ ...state, sidebarScope: scope });
}

export function sameSidebarScope(a: WorkbenchSidebarScope, b: WorkbenchSidebarScope): boolean {
	return a.kind === 'project'
		? b.kind === 'project' && a.projectId === b.projectId
		: a.kind === b.kind;
}

/** Whether the Workspaces in no Project are some of them all, so that listing them alone is a choice. */
export function offersRecentsScope({
	projects,
	workspaces,
}: Pick<ProjectWorkspaceState, 'projects' | 'workspaces'>): boolean {
	return projects.length > 0 && workspaces.some(({ projectId }) => projectId === null);
}

/** `scope` while there is something of its own to list, else every Workspace. */
export function heldSidebarScope(
	scope: WorkbenchSidebarScope,
	listed: Pick<ProjectWorkspaceState, 'projects' | 'workspaces'>,
): WorkbenchSidebarScope {
	switch (scope.kind) {
		case 'all':
			return scope;
		case 'project':
			return listed.projects.some(({ id }) => id === scope.projectId) ? scope : EVERY_WORKSPACE;
		case 'recents':
			return offersRecentsScope(listed) ? scope : EVERY_WORKSPACE;
	}
}

function activateWorkspace(
	state: ProjectWorkspaceState,
	workspaceId: string,
): ProjectWorkspaceTransition {
	const workspace = findWorkbenchWorkspace(state, workspaceId);
	if (workspace === undefined) return rejected(state, 'workspace-not-found');
	const expandedProjectIds =
		workspace.projectId === null
			? state.expandedProjectIds
			: includeExpandedProject(state, workspace.projectId);
	const recentsExpanded = state.recentsExpanded || workspace.projectId === null;
	if (
		state.activeLocation.kind === 'workspace' &&
		state.activeLocation.workspaceId === workspaceId &&
		expandedProjectIds === state.expandedProjectIds &&
		recentsExpanded === state.recentsExpanded
	)
		return unchanged(state);
	return applied({
		...state,
		activeLocation: { kind: 'workspace', workspaceId },
		expandedProjectIds,
		recentsExpanded,
		sidebarScope: scopeHoldingActiveWorkspace(state, {
			activeLocation: { kind: 'workspace', workspaceId },
			workspaces: state.workspaces,
		}),
	});
}

/**
 * The scope once this Client stands at `next`. Where it comes to another Workspace, or its Workspace
 * to another Project, a scope that does not hold that Workspace becomes its Project, or the
 * Workspaces in none. A scope chosen away from where this Client stands stays until then.
 */
export function scopeHoldingActiveWorkspace(
	previous: ProjectWorkspaceState,
	next: Pick<ProjectWorkspaceState, 'activeLocation' | 'workspaces'>,
): WorkbenchSidebarScope {
	const { sidebarScope } = previous;
	const { activeLocation } = next;
	if (sidebarScope.kind === 'all' || activeLocation.kind === 'no-workspace') return sidebarScope;
	const { workspaceId } = activeLocation;
	const projectId = next.workspaces.find(({ id }) => id === workspaceId)?.projectId ?? null;
	const before =
		previous.activeLocation.kind === 'workspace' &&
		previous.activeLocation.workspaceId === workspaceId
			? findWorkbenchWorkspace(previous, workspaceId)
			: undefined;
	if (before?.projectId === projectId) return sidebarScope;
	return projectId === null ? { kind: 'recents' } : { kind: 'project', projectId };
}

function includeExpandedProject(
	state: ProjectWorkspaceState,
	projectId: string,
): readonly string[] {
	return state.expandedProjectIds.includes(projectId)
		? state.expandedProjectIds
		: [...state.expandedProjectIds, projectId];
}

function applied(state: ProjectWorkspaceState): ProjectWorkspaceTransition {
	return { outcome: 'applied', rejection: null, state };
}

function unchanged(state: ProjectWorkspaceState): ProjectWorkspaceTransition {
	return { outcome: 'unchanged', rejection: null, state };
}

function rejected(
	state: ProjectWorkspaceState,
	rejection: ProjectWorkspaceRejection,
): ProjectWorkspaceTransition {
	return { outcome: 'rejected', rejection, state };
}

function assertProjectWorkspaceInvariants(state: ProjectWorkspaceState): void {
	const projectIds = new Set(state.projects.map((project) => project.id));
	const workspaceIds = new Set(state.workspaces.map((workspace) => workspace.id));
	if (heldSidebarScope(state.sidebarScope, state) !== state.sidebarScope)
		throw new Error('What the Sidebar lists does not exist.');
	const expanded = new Set<string>();
	for (const id of state.expandedProjectIds) {
		if (!projectIds.has(id) || expanded.has(id))
			throw new Error(`Expanded Project ${id} is missing or duplicated.`);
		expanded.add(id);
	}
	if (
		state.activeLocation.kind === 'workspace' &&
		!workspaceIds.has(state.activeLocation.workspaceId)
	)
		throw new Error('The active Workspace location does not exist.');
}
