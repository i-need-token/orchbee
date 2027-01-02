import { workbenchMessages, type IntlShape } from '@orchbee/i18n';

import type { WorkbenchActionMenuCommand } from '../types/workbench-action-menu';

/** The row that makes a Workspace at once, with the key that does the same. */
export function newWorkspaceRow(
	intl: IntlShape,
	onSelect: () => void,
	shortcut?: string,
): WorkbenchActionMenuCommand {
	return {
		icon: 'add',
		id: 'new-workspace',
		kind: 'command',
		label: intl.formatMessage(workbenchMessages.projectCreateWorkspace),
		onSelect,
		shortcut,
	};
}

/** The row that asks for the name of a new Project. */
export function newProjectRow(intl: IntlShape, onSelect: () => void): WorkbenchActionMenuCommand {
	return {
		icon: 'new-folder',
		id: 'new-project',
		kind: 'command',
		label: intl.formatMessage(workbenchMessages.projectNew),
		onSelect,
	};
}

/** The row that asks for a folder and opens it in a Workspace. */
export function openFolderRow(intl: IntlShape, onSelect: () => void): WorkbenchActionMenuCommand {
	return {
		icon: 'folder-opened',
		id: 'open-folder',
		kind: 'command',
		label: intl.formatMessage(workbenchMessages.workspaceOpenFolder),
		onSelect,
	};
}
