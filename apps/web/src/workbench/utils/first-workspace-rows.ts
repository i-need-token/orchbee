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

/**
 * The ways to a Workspace while there is none to start from. Each says under its name what a person
 * gets, a terminal in every case, because nothing on screen shows yet what a click leads to.
 */
export function firstWorkspaceRows(
	intl: IntlShape,
	{ createWorkspace, newFolderAvailable, newProject, newTerminalShortcutLabel }: StartWorkCommands,
): readonly WorkbenchActionMenuCommand[] {
	return [
		{
			...openFolderRow(intl, () => newProject('existing')),
			note: intl.formatMessage(workbenchMessages.workspaceFirstOpenFolder),
			whole: true,
		},
		...(newFolderAvailable
			? [
					{
						icon: 'new-folder' as const,
						id: 'new-project',
						kind: 'command' as const,
						label: intl.formatMessage(workbenchMessages.projectNew),
						note: intl.formatMessage(workbenchMessages.workspaceFirstNewProject),
						onSelect: () => newProject('new'),
						whole: true,
					},
				]
			: []),
		{
			icon: 'terminal',
			id: 'new-terminal',
			kind: 'command',
			label: intl.formatMessage(workbenchMessages.newTerminal),
			note: intl.formatMessage(workbenchMessages.workspaceFirstNewTerminal),
			onSelect: () => createWorkspace(),
			shortcut: newTerminalShortcutLabel,
			whole: true,
		},
	];
}
