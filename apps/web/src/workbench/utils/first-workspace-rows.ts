import { workbenchMessages, type IntlShape } from '@orchbee/i18n';

import type { WorkbenchActionMenuCommand } from '../types/workbench-action-menu';
import type { StartWorkCommands } from '../types/workbench-start-work';

/** The row that asks for a folder and opens it in a new Workspace. */
export function openFolderRow(intl: IntlShape, onSelect: () => void): WorkbenchActionMenuCommand {
	return {
		icon: 'folder-opened',
		id: 'open-folder',
		kind: 'command',
		label: intl.formatMessage(workbenchMessages.workspaceOpenFolder),
		onSelect,
	};
}

/** The ways to a Workspace while there is none to start from. */
export function firstWorkspaceRows(
	intl: IntlShape,
	{ createWorkspace, newFolderAvailable, newProject, newWorkspaceShortcutLabel }: StartWorkCommands,
): readonly WorkbenchActionMenuCommand[] {
	return [
		openFolderRow(intl, () => newProject('existing')),
		...(newFolderAvailable
			? [
					{
						icon: 'new-folder' as const,
						id: 'new-project',
						kind: 'command' as const,
						label: intl.formatMessage(workbenchMessages.projectNew),
						onSelect: () => newProject('new'),
					},
				]
			: []),
		{
			icon: 'add',
			id: 'home-folder',
			kind: 'command',
			label: intl.formatMessage(workbenchMessages.workspaceCreateInHomeFolder),
			onSelect: () => createWorkspace(),
			shortcut: newWorkspaceShortcutLabel,
			whole: true,
		},
	];
}
