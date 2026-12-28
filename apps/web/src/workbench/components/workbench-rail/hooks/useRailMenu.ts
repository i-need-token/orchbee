import { useMemoizedFn } from '@orchbee/foundation/react';
import type { ContextMenu } from '@orchbee/ui/components';
import * as React from 'react';

import type { ProjectWorkspaceState, WorkbenchProject } from '../../../../project-workspace';
import { useWorkspaceCreationActivation } from '../../../hooks/useWorkspaceCreationActivation';
import { useWorkspaceWorktrees } from '../../../hooks/useWorkspaceWorktrees';
import type { WorkbenchTerminalLocationActivationOrigin } from '../../../model/workbench-terminal-location-activation';
import type { WorkbenchActionContextMenuEntry } from '../../../types/workbench-action-menu';
import type {
	WorkbenchNavigationIconChoices,
	WorkbenchNavigationIcons,
} from '../../../types/workbench-navigation-icons';
import type { WorkbenchMachineMarks } from '../../../types/workbench-other-machines';
import type {
	WorkbenchWorkspaceLocation,
	WorkbenchWorkspaceLocationSource,
} from '../../../types/workbench-workspace-location';
import { projectNavigationMenu } from '../../../utils/projectNavigationMenu';
import { projectNewWorkspaceMenu } from '../../../utils/projectNewWorkspaceMenu';
import { subscribeToNothing } from '../../../utils/subscribeToNothing';
import { workbenchWorkspaceLocationLine } from '../../../utils/workbench-workspace-location-line';
import type {
	WorkbenchProjectNavigationMessages,
	WorkbenchSidebarWorkspaceCreation,
	WorkbenchWorktreeCommands,
} from '../../workbench-sidebar/types/workbench-sidebar-types';

const NO_LOCATIONS: ReadonlyMap<string, WorkbenchWorkspaceLocation> = new Map();

export interface RailMenuOptions {
	readonly activateWorkspace: (
		workspaceId: string,
		origin: WorkbenchTerminalLocationActivationOrigin,
	) => void;
	readonly createWorkspace: (input?: WorkbenchSidebarWorkspaceCreation) => void;
	readonly iconChoices: WorkbenchNavigationIconChoices | null;
	/** Each Workspace's machine, which a Project's folder on another machine names. */
	readonly machineMarks: WorkbenchMachineMarks | null;
	readonly messages: WorkbenchProjectNavigationMessages;
	/** The icons people chose for Projects, where the Session keeps them. */
	readonly navigationIcons: WorkbenchNavigationIcons | undefined;
	readonly projectWorkspaceState: ProjectWorkspaceState;
	readonly removeProject: (projectId: string) => void;
	/** The menu of the list as a whole. */
	readonly sidebarMenu: readonly WorkbenchActionContextMenuEntry[];
	readonly subscribeNavigation: (listener: () => void) => () => void;
	readonly workspaceLocationSource: WorkbenchWorkspaceLocationSource | undefined;
	/** Absent where the authority cannot reach Git for its Workspaces. */
	readonly worktreeCommands: WorkbenchWorktreeCommands | undefined;
}

interface RailMenu {
	/** The Project whose icon is being chosen beside its tile. */
	readonly choosingIcon: WorkbenchProject | null;
	readonly closeIconChooser: () => void;
	readonly closeRename: () => void;
	readonly entries: readonly WorkbenchActionContextMenuEntry[];
	readonly onOpenChange: NonNullable<React.ComponentProps<typeof ContextMenu>['onOpenChange']>;
	readonly open: boolean;
	/** Whether the open menu is that Project's, or for null the list's. */
	readonly openOf: (projectId: string | null) => boolean;
	/** Reads a Project's repository ahead of its menu, as the pointer or focus comes to its tile. */
	readonly prefetch: (projectId: string) => void;
	readonly renaming: WorkbenchProject | null;
}

/**
 * The rail's one menu, which is about what was pressed: a Project's own by its tile, the same as its
 * heading's in the Sidebar, else the menu of the list as a whole. The rail keeps what a Project's
 * menu opens, its icon's chooser and its rename, since the Sidebar may be hidden.
 */
export function useRailMenu({
	activateWorkspace,
	createWorkspace,
	iconChoices,
	machineMarks,
	messages,
	navigationIcons,
	projectWorkspaceState,
	removeProject,
	sidebarMenu,
	subscribeNavigation,
	workspaceLocationSource,
	worktreeCommands,
}: RailMenuOptions): RailMenu {
	const { projects, workspaces } = projectWorkspaceState;
	const [menuOpen, setMenuOpen] = React.useState(false);
	// Whose menu it is, kept while a closed one fades out.
	const [menuProjectId, setMenuProjectId] = React.useState<string | null>(null);
	const [choosingProjectId, setChoosingProjectId] = React.useState<string | null>(null);
	const [renamedProjectId, setRenamedProjectId] = React.useState<string | null>(null);
	const projectOf = (projectId: string | null): WorkbenchProject | null =>
		projects.find(({ id }) => id === projectId) ?? null;
	const activation = useWorkspaceCreationActivation({
		activateWorkspace: (workspaceId) => activateWorkspace(workspaceId, 'other'),
		projectWorkspaceState,
		subscribeNavigation,
	});
	// What is known already is enough, and a subscriber would have Git read every Workspace.
	const readLocations = (): ReadonlyMap<string, WorkbenchWorkspaceLocation> =>
		workspaceLocationSource?.getSnapshot() ?? NO_LOCATIONS;
	const locations = React.useSyncExternalStore(subscribeToNothing, readLocations, readLocations);
	const worktrees = useWorkspaceWorktrees({
		beginWorkspaceActivation: activation.begin,
		commands: worktreeCommands,
		locations: {
			get: (workspaceId) => {
				const location = locations.get(workspaceId);
				return location === undefined
					? undefined
					: { line: workbenchWorkspaceLocationLine(location) };
			},
		},
	});
	/** The Workspace whose repository a Project's Worktrees ▸ lists: its first, as in the Sidebar. */
	const worktreeSourceOf = (projectId: string): string | null =>
		workspaces.find((workspace) => workspace.projectId === projectId)?.id ?? null;

	const menuProject = projectOf(menuProjectId);
	const open = menuOpen && (menuProjectId === null || menuProject !== null);
	return {
		choosingIcon: projectOf(choosingProjectId),
		closeIconChooser: useMemoizedFn(() => setChoosingProjectId(null)),
		closeRename: useMemoizedFn(() => setRenamedProjectId(null)),
		entries:
			menuProject === null
				? sidebarMenu
				: projectNavigationMenu({
						dissolve: () => removeProject(menuProject.id),
						icon:
							navigationIcons === undefined || iconChoices === null
								? undefined
								: {
										chosen: iconChoices.projects[menuProject.id] !== undefined,
										reset: () =>
											navigationIcons.choose({ kind: 'project', projectId: menuProject.id }, null),
										showChooser: () => setChoosingProjectId(menuProject.id),
									},
						messages,
						newWorkspace: projectNewWorkspaceMenu({
							createWorkspace,
							machineMarks,
							messages,
							project: menuProject,
						}),
						showRename: () => setRenamedProjectId(menuProject.id),
						worktrees: worktrees.projectEntry(worktreeSourceOf(menuProject.id)),
					}),
		onOpenChange: useMemoizedFn((next, { event }) => {
			setMenuOpen(next);
			if (!next) return;
			const tile =
				event.target instanceof Element ? event.target.closest('[data-rail-project]') : null;
			const projectId = tile?.getAttribute('data-rail-project') ?? null;
			setMenuProjectId(projectId);
			const source = projectId === null ? null : worktreeSourceOf(projectId);
			if (source !== null) worktrees.refresh(source);
		}),
		open,
		openOf: (projectId) => open && menuProjectId === projectId,
		prefetch: useMemoizedFn((projectId: string) => {
			const source = worktreeSourceOf(projectId);
			if (source !== null) worktrees.prefetch(source);
		}),
		renaming: projectOf(renamedProjectId),
	};
}
