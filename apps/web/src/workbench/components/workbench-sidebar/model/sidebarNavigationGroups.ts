import {
	deriveProjectNameFromPath,
	type ProjectWorkspaceState,
	type WorkbenchProject,
	type WorkbenchWorkspace,
} from '../../../../project-workspace';
import type { WorkbenchWorktreeCreation } from '../../../types/workbench-worktrees';

export interface SidebarNavigationGroup {
	readonly key: string;
	readonly project: WorkbenchProject | null;
	/** A heading only. A Project gains commands and a drag target when the Server assigns its ID. */
	readonly pendingTitle: string | null;
	readonly workspaces: WorkbenchWorkspace[];
	readonly creations: WorkbenchWorktreeCreation[];
}

function group(
	key: string,
	project: WorkbenchProject | null,
	pendingTitle: string | null = null,
): SidebarNavigationGroup {
	return { key, project, pendingTitle, workspaces: [], creations: [] };
}

/**
 * Mirrors the Server's Alongside placement without writing to the navigation state. Workspaces
 * append to their Project. An ungrouped source and its peer form the last Project before Recents.
 */
export function sidebarNavigationGroups(
	state: ProjectWorkspaceState,
	creations: readonly WorkbenchWorktreeCreation[],
): readonly SidebarNavigationGroup[] {
	const projects = new Map(
		state.projects.map((project) => [project.id, group(project.id, project)]),
	);
	const pending = new Map<string, SidebarNavigationGroup>();
	const recents = group('ungrouped', null);
	for (const workspace of state.workspaces) {
		const target = workspace.projectId === null ? recents : projects.get(workspace.projectId);
		target?.workspaces.push(workspace);
	}
	for (const creation of creations) {
		const source = state.workspaces.find(
			(workspace) => workspace.id === creation.sourceWorkspaceId,
		);
		if (source === undefined) continue;
		if (source.projectId === null) {
			let target = pending.get(source.id);
			if (target === undefined) {
				const root = creation.repositoryRoot ?? source.directory?.path;
				target = group(
					`pending-${source.id}`,
					null,
					root === undefined ? source.name : deriveProjectNameFromPath(root),
				);
				target.workspaces.push(source);
				pending.set(source.id, target);
			}
			target.creations.push(creation);
			continue;
		}
		const target = projects.get(source.projectId);
		// Publication can beat the operation reply. Leave existing namesakes alone.
		if (
			target === undefined ||
			target.workspaces.some(
				(workspace) =>
					workspace.name === creation.name && !creation.previousWorkspaceIds.has(workspace.id),
			)
		)
			continue;
		target.creations.push(creation);
	}
	const groups = [...projects.values(), ...pending.values()];
	if (recents.workspaces.length > pending.size) {
		groups.push(
			pending.size === 0
				? recents
				: {
						...recents,
						workspaces: recents.workspaces.filter((workspace) => !pending.has(workspace.id)),
					},
		);
	}
	return groups;
}
