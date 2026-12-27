import {
	automaticNavigationIconColor,
	resolveNavigationIcon,
	type NavigationIconView,
} from '../../navigation-icon';
import type { WorkbenchProject, WorkbenchWorkspace } from '../../project-workspace';
import type { WorkbenchNavigationIconChoices } from '../types/workbench-navigation-icons';

/**
 * A Workspace's icon under the name a place shows for it. In a Project it is the letters of that
 * name in a color of its own, until a person chooses otherwise. Outside a Project it is null until a
 * person chooses something: the Workspace keeps the folder each place draws for one, and a color
 * alone colors that folder. Null as well where the Session keeps no icons.
 */
export function workspaceIconView(
	choices: WorkbenchNavigationIconChoices | null | undefined,
	workspace: Pick<WorkbenchWorkspace, 'id' | 'projectId'>,
	name: string,
): NavigationIconView | null {
	if (choices === null || choices === undefined) return null;
	const choice = choices.workspaces[workspace.id];
	if (workspace.projectId === null && choice === undefined) return null;
	return resolveNavigationIcon({
		automaticColor: automaticNavigationIconColor(workspace.id),
		choice,
		fallback: workspace.projectId === null ? 'folder' : 'letters',
		name,
	});
}

/** Every listed Workspace's icon by its identifier, as `workspaceIconView` settles it. */
export function workspaceIconReader(
	choices: WorkbenchNavigationIconChoices | null,
	workspaces: readonly Pick<WorkbenchWorkspace, 'id' | 'name' | 'projectId'>[],
): (workspaceId: string) => NavigationIconView | null {
	const listed = new Map(workspaces.map((workspace) => [workspace.id, workspace]));
	return (workspaceId) => {
		const workspace = listed.get(workspaceId);
		return workspace === undefined ? null : workspaceIconView(choices, workspace, workspace.name);
	};
}

/**
 * A Project's icon beside its name: none until a person chooses one, since a Project only organizes
 * the Workspaces below it.
 */
export function projectIconView(
	choices: WorkbenchNavigationIconChoices | null | undefined,
	project: Pick<WorkbenchProject, 'id' | 'name'>,
): NavigationIconView | null {
	const choice = choices?.projects[project.id];
	return choice === undefined
		? null
		: resolveNavigationIcon({
				automaticColor: automaticNavigationIconColor(project.id),
				choice,
				fallback: 'letters',
				name: project.name,
			});
}

/**
 * A Project's icon where it stands for the Project by itself, without its name: what the person
 * chose, else the letters of its name in a color of its own, as a Workspace in a Project has.
 */
export function projectTileIconView(
	choices: WorkbenchNavigationIconChoices | null,
	project: Pick<WorkbenchProject, 'id' | 'name'>,
): NavigationIconView {
	return resolveNavigationIcon({
		automaticColor: automaticNavigationIconColor(project.id),
		choice: choices?.projects[project.id],
		fallback: 'letters',
		name: project.name,
	});
}
