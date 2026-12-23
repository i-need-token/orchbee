import { fileExplorerMessages, fileOverlayMessages } from '@orchbee/i18n';

import { fileTabFile, type FileTab, type FileTabContents } from '../../file-overlay';
import type { VirtualTreeMenuGroup } from '../../virtual-tree';
import { WORKBENCH_ACTION_IDS } from '../actions/workbench-action-ids';
import {
	fileOverlayMenuCommands,
	type FileOverlayMenuItem,
	type FileOverlayMenuOptions,
} from './file-overlay-menus';

/** The editor that shows a tab's file; null for a tab that shows none, or a change of one. */
type FileTabEditor = ReturnType<FileTabContents['editorOf']>;

/** The row a menu is for, as VS Code's conditions know it. */
interface OpenEditorsMenuRow {
	readonly editor: FileTabEditor;
	/** The other tabs the menu's items act on. */
	readonly others: readonly string[];
	readonly tab: FileTab;
}

type OpenEditorsMenuItem = FileOverlayMenuItem & {
	/** Whether VS Code's menu shows the item for a row; absent shows it wherever its Action is offered. */
	readonly when?: (row: OpenEditorsMenuRow) => boolean;
};

/** Whether the tab's editor is one that VS Code's does not let edit. */
function isReadonly({ editor, tab: { input } }: OpenEditorsMenuRow): boolean {
	switch (input.kind) {
		case 'change':
			return input.right.kind !== 'file' && input.right.kind !== 'untitled';
		case 'commit-diff':
		case 'git-graph':
		case 'git-output':
		case 'markdown-preview':
		case 'multi-diff':
		case 'stash-diff':
			return true;
		case 'commit-message':
		case 'search-editor':
		case 'search-file':
		case 'untitled':
			return false;
		case 'file':
			return editor !== null && editor !== 'text-editor';
	}
}

/** Whether what the tab's editor saves is a new file, which Revert File would close. */
function isNewFile({ tab: { input } }: OpenEditorsMenuRow): boolean {
	return input.kind === 'change' ? input.right.kind === 'untitled' : input.kind === 'untitled';
}

/** Whether the tab shows a file, or a version of one that VS Code's file systems hold. */
function isOnFileSystem({ tab: { input } }: OpenEditorsMenuRow): boolean {
	return (
		fileTabFile(input) !== null ||
		(input.kind === 'change' && (input.right.kind === 'git' || input.right.kind === 'history'))
	);
}

/**
 * VS Code's menu of its Open Editors as Orchbee offers it, `MenuId.OpenEditorsContext`, group by group
 * in VS Code's order and labelled with VS Code's menu titles.
 */
const OPEN_EDITORS_MENU: readonly (readonly OpenEditorsMenuItem[])[] = [
	[
		{
			actionId: WORKBENCH_ACTION_IDS.revealFileOverlayTabInOS,
			label: fileExplorerMessages.revealInOS,
			target: 'tab',
		},
	],
	[
		{
			actionId: WORKBENCH_ACTION_IDS.copyFileOverlayTabPath,
			label: fileExplorerMessages.copyPath,
			target: 'tab',
		},
		{
			actionId: WORKBENCH_ACTION_IDS.copyFileOverlayTabRelativePath,
			label: fileExplorerMessages.copyRelativePath,
			target: 'tab',
		},
	],
	[
		{
			actionId: WORKBENCH_ACTION_IDS.reopenFileOverlayTabWith,
			label: fileOverlayMessages.reopenWith,
			target: 'tab',
		},
	],
	[
		{
			actionId: WORKBENCH_ACTION_IDS.saveFileOverlayTab,
			label: fileOverlayMessages.save,
			target: 'tab',
			unsavedOnly: 'enabled',
			when: (row) => !isReadonly(row),
		},
		{
			actionId: WORKBENCH_ACTION_IDS.revertFileOverlayTab,
			label: fileOverlayMessages.revertFile,
			target: 'tab',
			unsavedOnly: 'enabled',
			when: (row) => !isReadonly(row) && !isNewFile(row),
		},
	],
	[
		{
			actionId: WORKBENCH_ACTION_IDS.compareFileOverlayTabWithSaved,
			label: fileOverlayMessages.tabMenuCompareWithSaved,
			target: 'tab',
			unsavedOnly: 'enabled',
			when: (row) => isOnFileSystem(row) && row.others.length !== 1,
		},
		{
			actionId: WORKBENCH_ACTION_IDS.compareFileOverlayTabWithSelected,
			label: fileExplorerMessages.compareWithSelected,
			target: 'tab',
		},
		{
			actionId: WORKBENCH_ACTION_IDS.compareSelectedFileOverlayTabs,
			label: fileExplorerMessages.compareSelected,
			target: 'tab',
		},
		{
			actionId: WORKBENCH_ACTION_IDS.selectFileOverlayTabForCompare,
			label: fileExplorerMessages.selectForCompare,
			target: 'tab',
		},
	],
	[
		{
			actionId: WORKBENCH_ACTION_IDS.closeFileOverlayTab,
			label: fileOverlayMessages.tabMenuClose,
			target: 'tab',
		},
		{
			actionId: WORKBENCH_ACTION_IDS.closeOtherFileOverlayTabs,
			label: fileOverlayMessages.tabMenuCloseOthers,
			target: 'tab',
		},
		{
			actionId: WORKBENCH_ACTION_IDS.closeSavedFileOverlayTabs,
			label: fileOverlayMessages.tabMenuCloseSaved,
			target: 'tab',
		},
		{
			actionId: WORKBENCH_ACTION_IDS.closeAllFileOverlayTabs,
			label: fileOverlayMessages.tabMenuCloseAll,
			target: 'tab',
		},
	],
];

/**
 * One row's menu as it opens: each item VS Code's menu shows for that row, which acts on the row's tab
 * and the others, the tabs selected with it.
 */
export function buildOpenEditorsMenu(
	row: OpenEditorsMenuRow,
	options: Omit<FileOverlayMenuOptions, 'others' | 'severalSelected' | 'tabId' | 'unsaved'>,
): readonly VirtualTreeMenuGroup[] {
	const rowOptions: FileOverlayMenuOptions = {
		...options,
		others: row.others,
		severalSelected: row.others.length > 0,
		tabId: row.tab.id,
		unsaved: row.tab.unsaved,
	};
	return OPEN_EDITORS_MENU.map((items) =>
		fileOverlayMenuCommands(
			items.filter(({ when }) => when === undefined || when(row)),
			'context-menu',
			rowOptions,
		),
	).filter((group) => group.length > 0);
}
