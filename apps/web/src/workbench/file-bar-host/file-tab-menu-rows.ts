import { fileExplorerMessages, fileOverlayMessages, fileSearchMessages } from '@orchbee/i18n';
import type { ProductIconName } from '@orchbee/ui/components';

import { WORKBENCH_ACTION_IDS } from '../actions/workbench-action-ids';
import type { WorkbenchActionMenuCommand } from '../types/workbench-action-menu';
import {
	fileOverlayMenuCommands,
	type FileOverlayMenuItem,
	type FileOverlayMenuOptions,
} from './file-overlay-menus';

interface FileTabMenuRow {
	readonly icon: ProductIconName;
	readonly item: FileOverlayMenuItem;
}

/** A file's path, which VS Code's tab menu copies. */
const COPY_PATH_ROWS: readonly FileTabMenuRow[] = [
	{
		icon: 'copy',
		item: {
			actionId: WORKBENCH_ACTION_IDS.copyFileOverlayTabPath,
			label: fileExplorerMessages.copyPath,
			target: 'tab',
		},
	},
	{
		icon: 'copy',
		item: {
			actionId: WORKBENCH_ACTION_IDS.copyFileOverlayTabRelativePath,
			label: fileExplorerMessages.copyRelativePath,
			target: 'tab',
		},
	},
];

/** Where a file is, which VS Code's tab menu copies and shows. */
const PATH_ROWS: readonly FileTabMenuRow[] = [
	...COPY_PATH_ROWS,
	{
		icon: 'folder-opened',
		item: {
			actionId: WORKBENCH_ACTION_IDS.revealFileOverlayTabInOS,
			label: fileExplorerMessages.revealInOS,
			target: 'tab',
		},
	},
	{
		icon: 'files',
		item: {
			actionId: WORKBENCH_ACTION_IDS.revealFileOverlayTabInExplorer,
			label: fileSearchMessages.revealInExplorer,
			target: 'tab',
		},
	},
];

const KEEP_ROWS: readonly FileTabMenuRow[] = [
	{
		icon: 'file',
		item: {
			actionId: WORKBENCH_ACTION_IDS.keepFileOverlayTab,
			label: fileOverlayMessages.tabMenuKeepOpen,
			target: 'tab',
		},
	},
];

const SAVE_ROWS: readonly FileTabMenuRow[] = [
	{
		icon: 'save',
		item: {
			actionId: WORKBENCH_ACTION_IDS.saveFileOverlayTab,
			label: fileOverlayMessages.save,
			target: 'tab',
			unsavedOnly: 'shown',
		},
	},
	{
		icon: 'save-as',
		item: {
			actionId: WORKBENCH_ACTION_IDS.saveFileOverlayTabAs,
			label: fileOverlayMessages.saveAs,
			target: 'tab',
			unsavedOnly: 'shown',
		},
	},
];

/** What the free end of VS Code's tab bar offers. */
const BLANK_ROWS: readonly FileTabMenuRow[] = [
	{
		icon: 'new-file',
		item: {
			actionId: WORKBENCH_ACTION_IDS.newUntitledFileOverlayTab,
			label: fileOverlayMessages.tabMenuNewTextFile,
			target: 'row',
		},
	},
	{
		icon: 'go-to-file',
		item: {
			actionId: WORKBENCH_ACTION_IDS.goToFile,
			label: fileOverlayMessages.tabMenuOpenFile,
			target: 'row',
		},
	},
];

function commandsOf(
	rows: readonly FileTabMenuRow[],
	options: FileOverlayMenuOptions,
): readonly WorkbenchActionMenuCommand[] {
	return rows.flatMap(({ icon, item }) =>
		fileOverlayMenuCommands([item], 'context-menu', options).map(
			({ disabled, id, label, run }) => ({
				disabled,
				icon,
				id,
				kind: 'command' as const,
				label,
				onSelect: run,
			}),
		),
	);
}

/**
 * The rows a Tab's menu adds for the one file it shows, as the menu opens; like the menu's own rows,
 * they show no keys, which leaves their words room.
 */
export function buildPanelFileTabRows(
	options: FileOverlayMenuOptions,
): readonly WorkbenchActionMenuCommand[] {
	return commandsOf(PATH_ROWS, options);
}

/** The rows the menus of a Panel's title bar add for the file the Panel shows, as they open. */
export function buildPanelTitleRows(
	options: FileOverlayMenuOptions,
): readonly WorkbenchActionMenuCommand[] {
	return commandsOf(COPY_PATH_ROWS, options);
}

/**
 * The rows a Tab's menu adds for a view this window alone holds, as the menu opens: Keep Open for one
 * open for a look, the saves of unsaved text, then what a file's Tab adds.
 */
export function buildOwnViewTabRows(
	options: FileOverlayMenuOptions,
): readonly WorkbenchActionMenuCommand[] {
	const keep = commandsOf(KEEP_ROWS, options).filter(({ disabled }) => disabled !== true);
	return [...keep, ...commandsOf(SAVE_ROWS, options), ...commandsOf(PATH_ROWS, options)];
}

/** The menu of the blank space of a floating window's row that holds only this window's own views. */
export function buildOwnViewRowMenu(
	options: FileOverlayMenuOptions,
): readonly WorkbenchActionMenuCommand[] {
	return commandsOf(BLANK_ROWS, options);
}
