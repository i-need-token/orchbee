import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';

import type { ProjectWorkspaceState, WorkbenchProject } from '../../project-workspace';
import type { WorkbenchWorktreeCommands } from '../components/workbench-sidebar/types/workbench-sidebar-types';
import type { WorkbenchActionMenuEntry } from '../types/workbench-action-menu';
import type { WorkbenchMachineMarks } from '../types/workbench-other-machines';
import type { StartWorkCommands } from '../types/workbench-start-work';
import { newWorkspaceSource, projectWorkSource } from '../utils/new-workspace-source';
import { projectFolderRows } from '../utils/projectFolderRows';
import { newProjectRow, newWorkspaceRow, openFolderRow } from '../utils/start-work-rows';
import { useWorkspaceWorktrees, type WorkspaceOwnWorktrees } from './useWorkspaceWorktrees';

interface UseStartWorkMenusOptions {
	readonly locations: Parameters<typeof useWorkspaceWorktrees>[0]['locations'];
	/** Each Workspace's machine, which a Project's folder on another machine names. */
	readonly machineMarks: WorkbenchMachineMarks | null;
	readonly projectWorkspaceState: ProjectWorkspaceState;
	readonly startWork: StartWorkCommands;
	/** Absent where the authority cannot reach Git for its Workspaces. */
	readonly worktreeCommands: WorkbenchWorktreeCommands | undefined;
}

export interface StartWorkMenus {
	/** Makes a Workspace in a Project at once. */
	readonly createIn: (projectId: string) => void;
	/** Whether Git is known where a Workspace stands, without which it has no changes and no graph. */
	readonly inGit: (workspaceId: string) => boolean;
	/** What the `+` offers, and the list's own menu first: work from where the person is. */
	readonly list: () => readonly WorkbenchActionMenuEntry[];
	readonly own: (workspaceId: string) => WorkspaceOwnWorktrees;
	/** What a Project's `+` offers, and its menu first. */
	readonly project: (project: WorkbenchProject) => readonly WorkbenchActionMenuEntry[];
	/**
	 * The rows of a Workspace's menu that start work from it. Those about branches show only where it
	 * stands in Git itself; the `+` and its Project's menu also reach where the others of it stand.
	 */
	readonly workspace: (workspaceId: string) => readonly WorkbenchActionMenuEntry[];
	/**
	 * Reads Git for the rows ahead of their menu, for a Workspace, a Project or, for null, the list,
	 * as the pointer or keyboard focus comes to what opens it.
	 */
	readonly prefetch: (of: StartWorkPlace) => void;
	/** Reads Git for the rows again; a menu calls it each time it opens. */
	readonly refresh: (of: StartWorkPlace) => void;
}

/** What a menu that starts work belongs to; null for the list as a whole. */
type StartWorkPlace = { readonly projectId: string } | { readonly workspaceId: string } | null;

/**
 * The rows that start work: a new Workspace at once, where the person is, and, where Git is, one on a
 * new branch or on one that exists; then one in another folder. They stand in this order under the
 * same names in every menu, and what they make lands in the Project they start from. The `+` also
 * makes a Project, and while nothing is open yet it offers these two things alone.
 */
export function useStartWorkMenus({
	locations,
	machineMarks,
	projectWorkspaceState,
	startWork,
	worktreeCommands,
}: UseStartWorkMenusOptions): StartWorkMenus {
	const intl = useOrchbeeIntl();
	const { createWorkspace, newWorkspaceShortcutLabel } = startWork;
	const worktrees = useWorkspaceWorktrees({
		commands: worktreeCommands,
		locations,
		workspaces: projectWorkspaceState.workspaces,
	});
	const keySource = newWorkspaceSource(projectWorkspaceState);
	const beside = (workspaceId: string) =>
		newWorkspaceRow(
			intl,
			() => createWorkspace({ besideWorkspaceId: workspaceId }),
			// The key does the same where it starts from that Workspace too.
			keySource.workspaceId === workspaceId ? newWorkspaceShortcutLabel : undefined,
		);
	const sourceOf = (of: StartWorkPlace): string | null => {
		if (of === null) return keySource.workspaceId;
		return 'workspaceId' in of
			? of.workspaceId
			: projectWorkSource(projectWorkspaceState, of.projectId);
	};
	const createIn = (projectId: string) => createWorkspace({ inProjectId: projectId });
	return {
		createIn,
		inGit: worktrees.inGit,
		list: () => {
			const { workspaceId } = keySource;
			const made = [
				newWorkspaceRow(intl, () => createWorkspace(), newWorkspaceShortcutLabel),
				newProjectRow(intl, startWork.newProject),
			];
			return workspaceId === null
				? made
				: [
						...made,
						{ id: 'open-separator', kind: 'separator' },
						...worktrees.branches(workspaceId),
						openFolderRow(intl, startWork.openFolder),
					];
		},
		own: worktrees.own,
		prefetch: (of) => {
			const source = sourceOf(of);
			if (source !== null) worktrees.prefetch(source);
		},
		project: (project) => {
			const source = projectWorkSource(projectWorkspaceState, project.id);
			const folder = openFolderRow(intl, () =>
				createWorkspace({ projectId: project.id, selectDirectory: true }),
			);
			if (source === null) return [newWorkspaceRow(intl, () => createIn(project.id)), folder];
			return [
				// A Project in several folders asks which of them it is.
				project.folders.length > 1
					? {
							groups: [
								{
									commands: projectFolderRows({ createWorkspace, machineMarks, project }),
									id: 'project-folders',
								},
							],
							icon: 'add',
							id: 'new-workspace',
							kind: 'submenu',
							label: intl.formatMessage(workbenchMessages.projectCreateWorkspace),
						}
					: beside(source),
				...worktrees.branches(source),
				folder,
			];
		},
		refresh: (of) => {
			const source = sourceOf(of);
			if (source !== null) worktrees.refresh(source);
		},
		workspace: (workspaceId) => {
			const { addRepository } = worktrees.own(workspaceId);
			return [
				beside(workspaceId),
				...(worktrees.inGit(workspaceId) ? worktrees.branches(workspaceId) : []),
				...(addRepository === null ? [] : [addRepository]),
			];
		},
	};
}
