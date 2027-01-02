import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';

import type { ProjectWorkspaceState, WorkbenchProject } from '../../project-workspace';
import type { WorkbenchWorktreeCommands } from '../components/workbench-sidebar/types/workbench-sidebar-types';
import type {
	WorkbenchActionMenuCommand,
	WorkbenchActionMenuEntry,
} from '../types/workbench-action-menu';
import type { WorkbenchMachineMarks } from '../types/workbench-other-machines';
import type { StartWorkCommands } from '../types/workbench-start-work';
import { firstWorkspaceRows, openFolderRow } from '../utils/first-workspace-rows';
import { newWorkspaceSource, projectWorkSource } from '../utils/new-workspace-source';
import { projectFolderRows } from '../utils/projectFolderRows';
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
 * The rows that start work: a new branch with its own files, one that exists, another Workspace in
 * the same folder, and another folder. They stand in this order under the same names in every menu,
 * and each says what it does, so nobody has to know first what a worktree is. What they make lands in
 * the Project they start from.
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
	const sameFolderLabel = intl.formatMessage(workbenchMessages.workspaceCreateInSameFolder);
	const sameFolder = (workspaceId: string): WorkbenchActionMenuCommand => ({
		icon: 'add',
		id: 'same-folder',
		kind: 'command',
		label: sameFolderLabel,
		onSelect: () => createWorkspace({ besideWorkspaceId: workspaceId }),
		// The key does the same where it starts from that Workspace too.
		shortcut: keySource.workspaceId === workspaceId ? newWorkspaceShortcutLabel : undefined,
		whole: true,
	});
	const sourceOf = (of: StartWorkPlace): string | null => {
		if (of === null) return keySource.workspaceId;
		return 'workspaceId' in of
			? of.workspaceId
			: projectWorkSource(projectWorkspaceState, of.projectId);
	};
	return {
		inGit: worktrees.inGit,
		list: () => {
			const { workspaceId } = keySource;
			return workspaceId === null
				? firstWorkspaceRows(intl, startWork)
				: [
						...worktrees.branches(workspaceId),
						sameFolder(workspaceId),
						openFolderRow(intl, () => startWork.newProject('existing')),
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
			if (source === null) return [folder];
			return [
				...worktrees.branches(source),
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
							id: 'same-folder',
							kind: 'submenu',
							label: sameFolderLabel,
							whole: true,
						}
					: sameFolder(source),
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
				...(worktrees.inGit(workspaceId) ? worktrees.branches(workspaceId) : []),
				sameFolder(workspaceId),
				...(addRepository === null ? [] : [addRepository]),
			];
		},
	};
}
