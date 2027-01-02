import type { WorkbenchProject } from '../../project-workspace';
import type { WorkbenchSidebarWorkspaceCreation } from '../components/workbench-sidebar/types/workbench-sidebar-types';
import type { WorkbenchActionMenuCommand } from '../types/workbench-action-menu';
import type { WorkbenchMachineMarks } from '../types/workbench-other-machines';

interface ProjectFolderRowsOptions {
	readonly createWorkspace: (input: WorkbenchSidebarWorkspaceCreation) => void;
	/** Each Workspace's machine mark, which a folder on another machine than this computer writes. */
	readonly machineMarks: WorkbenchMachineMarks | null;
	readonly project: WorkbenchProject;
}

/** Folder names may differ only in ASCII case on hosts that ignore it, as the TUI compares them. */
function asciiLowerCase(value: string): string {
	return value.replaceAll(/[A-Z]/gu, (letter) => letter.toLowerCase());
}

function folderName(path: string): string {
	const name = path
		.replace(/[/\\]+$/u, '')
		.split(/[/\\]/u)
		.at(-1);
	return name === undefined || name === '' ? path : name;
}

/**
 * The folders in which a Project's Workspaces stand, one row for each machine a folder is on, as the
 * TUI lists them; choosing one makes another Workspace there.
 */
export function projectFolderRows({
	createWorkspace,
	machineMarks,
	project,
}: ProjectFolderRowsOptions): readonly WorkbenchActionMenuCommand[] {
	const names = project.folders.map(({ path }) => asciiLowerCase(folderName(path)));
	return project.folders.map(({ machine, path, workspaceId }, index) => {
		// A folder name shared on one machine is ambiguous, so those rows show their whole path;
		// on different machines the machine mark tells them apart.
		const shared =
			project.folders.filter(
				(other, otherIndex) => other.machine === machine && names[otherIndex] === names[index],
			).length > 1;
		const name = shared ? path : folderName(path);
		// A folder on another machine names it, as the Workspace that stands there does.
		const mark = machine === undefined ? undefined : machineMarks?.workspaces[workspaceId];
		return {
			icon: 'folder',
			id: `folder-${index}`,
			kind: 'command',
			label: mark === undefined ? name : `${name} @${mark.name}`,
			// A folder is a place on one machine, so the Workspace opens on the machine it is on.
			onSelect: () =>
				createWorkspace(
					machine === undefined
						? { path, projectId: project.id }
						: { machine, path, projectId: project.id },
				),
		};
	});
}
