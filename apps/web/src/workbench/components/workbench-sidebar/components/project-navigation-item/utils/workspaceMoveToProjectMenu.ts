import type {
	ProjectWorkspaceState,
	WorkbenchWorkspace,
} from '../../../../../../project-workspace';
import { projectIconView } from '../../../../../model/workbench-navigation-icon-views';
import type {
	WorkbenchActionMenuCommand,
	WorkbenchActionMenuEntry,
} from '../../../../../types/workbench-action-menu';
import type { WorkbenchNavigationIconChoices } from '../../../../../types/workbench-navigation-icons';
import { navigationIconMark } from '../../../../../utils/navigation-icon-mark';
import type { WorkbenchProjectNavigationMessages } from '../../../types/workbench-sidebar-types';

interface WorkspaceMoveToProjectMenuOptions {
	/** What people chose for the icons of Projects; undefined where the Session keeps none. */
	readonly icons: WorkbenchNavigationIconChoices | undefined;
	readonly messages: WorkbenchProjectNavigationMessages;
	readonly setWorkspaceProject: (workspaceId: string, projectId: string | null) => void;
	readonly showWorkspaceProjectCreation: (workspaceId: string) => void;
	readonly state: ProjectWorkspaceState;
	readonly workspace: WorkbenchWorkspace;
}

/**
 * A Workspace's Move to Project submenu, as the TUI composes it: the other Projects in navigation
 * order, then New Project and, for a grouped Workspace, Remove from Project. A Project that has an
 * icon leads with it.
 */
export function workspaceMoveToProjectMenu({
	icons,
	messages,
	setWorkspaceProject,
	showWorkspaceProjectCreation,
	state,
	workspace,
}: WorkspaceMoveToProjectMenuOptions): WorkbenchActionMenuEntry {
	const organization: WorkbenchActionMenuCommand[] = [
		{
			icon: 'add',
			id: 'new-project',
			kind: 'command',
			label: messages.workspaceMenuNewProject,
			onSelect: () => showWorkspaceProjectCreation(workspace.id),
		},
	];
	if (workspace.projectId !== null) {
		organization.push({
			icon: 'ungroup',
			id: 'ungroup',
			kind: 'command',
			label: messages.workspaceUngroup,
			onSelect: () => setWorkspaceProject(workspace.id, null),
		});
	}
	return {
		groups: [
			{
				commands: state.projects
					.filter((project) => project.id !== workspace.projectId)
					.map(
						(project): WorkbenchActionMenuCommand => ({
							icon: 'folder',
							id: project.id,
							kind: 'command',
							label: project.name,
							leadingMark: navigationIconMark(projectIconView(icons, project)),
							onSelect: () => setWorkspaceProject(workspace.id, project.id),
						}),
					),
				id: 'projects',
			},
			{ commands: organization, id: 'organization' },
		].filter((group) => group.commands.length > 0),
		icon: 'folder',
		id: 'workspace-project',
		kind: 'submenu',
		label: messages.workspaceMoveToProject,
	};
}
