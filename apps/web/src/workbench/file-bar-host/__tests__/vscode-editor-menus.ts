/**
 * VS Code's file tab menus, transcribed from Visual Studio Code (Code - OSS) at commit
 * ef5ca45a6e545e4767e0117905ee9d6120b86e11:
 *
 * - The tab menu, `MenuId.EditorTitleContext` with the built-in extensions'
 *   `editor/title/context` entries.
 * - The title actions, `MenuId.EditorTitle` as the editor part registers it for every editor;
 *   the slices that add other kinds of tab add the items VS Code shows for those kinds.
 *
 * The items stand in VS Code's menu order. An item Orchbee offers names its Action and keeps VS
 * Code's `when` and `precondition` over the context keys below; an item that a tab's content adds
 * while it shows, as a diff's does, names its Action alone; every other item names the reason it is
 * left out.
 *
 * MIT License
 *
 * Copyright (c) 2015 - present Microsoft Corporation
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
 * associated documentation files (the "Software"), to deal in the Software without restriction,
 * including without limitation the rights to use, copy, modify, merge, publish, distribute,
 * sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or
 * substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT
 * NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
 * NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
 * DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT
 * OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */

/**
 * The context keys the menus read, by VS Code's names. Each is about the tab the menu is for, the tab
 * right-clicked or the active tab for the title actions, but those of the selected tabs, which are the
 * row's, and of the selected rows of the Open Editors.
 */
type VSCodeContextKey =
	| 'activeEditorAvailableEditorIds'
	| 'activeEditorCannotClose'
	| 'activeEditorIsDirty'
	| 'activeEditorIsLastInGroup'
	| 'activeEditorIsNotPreview'
	| 'activeEditorIsPinned'
	| 'config.workbench.editor.enablePreview'
	| 'editorPartModal'
	| 'editorTabsVisible'
	| 'isFileSystemResource'
	| 'listDoubleSelection'
	| 'multipleEditorsSelectedInGroup'
	| 'resourceSelectedForCompare'
	| 'resourceSet'
	| 'SelectedEditorsInGroupFileOrUntitledResourceContextKey'
	| 'twoEditorsSelectedInGroup';

export type VSCodeCondition =
	| { readonly and: readonly VSCodeCondition[] }
	| { readonly equals: string; readonly key: 'resourceLangId' | 'resourceScheme' }
	| { readonly key: 'groupEditorsCount'; readonly notEquals: number }
	| { readonly key: VSCodeContextKey }
	| { readonly not: VSCodeCondition }
	| { readonly or: readonly VSCodeCondition[] };

export interface VSCodeMenuItem {
	readonly command: string;
	readonly group: string;
	readonly orchbee:
		| { readonly action: string; readonly kind: 'offered' }
		| { readonly action: string; readonly kind: 'content' }
		| { readonly kind: 'excluded'; readonly reason: string };
	readonly order: number;
	readonly precondition?: VSCodeCondition;
	readonly title: string;
	readonly when?: VSCodeCondition;
}

export const VSCODE_EDITOR_TITLE_CONTEXT: readonly VSCodeMenuItem[] = [
	{
		command: 'workbench.action.closeActiveEditor',
		group: '1_close',
		orchbee: { action: 'file-overlay.tab.close', kind: 'offered' },
		order: 10,
		title: 'Close',
		when: { not: { key: 'activeEditorCannotClose' } },
	},
	{
		command: 'workbench.action.closeOtherEditors',
		group: '1_close',
		orchbee: { action: 'file-overlay.tab.close-others', kind: 'offered' },
		order: 20,
		precondition: { key: 'groupEditorsCount', notEquals: 1 },
		title: 'Close Others',
	},
	{
		command: 'workbench.action.closeEditorsToTheRight',
		group: '1_close',
		orchbee: { action: 'file-overlay.tab.close-right', kind: 'offered' },
		order: 30,
		precondition: {
			and: [
				{ not: { key: 'activeEditorIsLastInGroup' } },
				{ not: { key: 'multipleEditorsSelectedInGroup' } },
			],
		},
		title: 'Close to the Right',
		when: { key: 'editorTabsVisible' },
	},
	{
		command: 'workbench.action.closeUnmodifiedEditors',
		group: '1_close',
		orchbee: { action: 'file-overlay.tab.close-saved', kind: 'offered' },
		order: 40,
		title: 'Close Saved',
	},
	{
		command: 'workbench.action.closeEditorsInGroup',
		group: '1_close',
		orchbee: { action: 'file-overlay.tab.close-all', kind: 'offered' },
		order: 50,
		title: 'Close All',
	},
	{
		command: 'workbench.action.browser.closeAllInGroup',
		group: '1_close',
		orchbee: { kind: 'excluded', reason: 'The Integrated Browser' },
		order: 55,
		title: 'Close All Browser Tabs',
	},
	{
		command: 'workbench.action.files.save',
		group: '1_close_save',
		orchbee: { action: 'file-overlay.tab.save', kind: 'offered' },
		order: 10,
		title: 'Save',
		when: { key: 'activeEditorIsDirty' },
	},
	{
		command: 'workbench.action.files.saveAs',
		group: '1_close_save',
		orchbee: { action: 'file-overlay.tab.save-as', kind: 'offered' },
		order: 20,
		precondition: { not: { key: 'multipleEditorsSelectedInGroup' } },
		title: 'Save As...',
		when: { key: 'activeEditorIsDirty' },
	},
	{
		command: 'compareSelected',
		group: '1_compare',
		orchbee: { action: 'file-overlay.tab.compare-selected', kind: 'offered' },
		order: 30,
		title: 'Compare Selected',
		when: {
			and: [
				{ key: 'resourceSet' },
				{ key: 'twoEditorsSelectedInGroup' },
				{ key: 'SelectedEditorsInGroupFileOrUntitledResourceContextKey' },
			],
		},
	},
	{
		command: 'workbench.action.chat.copySessionLink',
		group: '1_cutcopypaste',
		orchbee: { kind: 'excluded', reason: 'AI items' },
		order: 0,
		title: 'Copy Link',
	},
	{
		command: 'copyFilePath',
		group: '1_cutcopypaste',
		orchbee: { action: 'file-overlay.tab.copy-path', kind: 'offered' },
		order: 0,
		title: 'Copy Path',
		when: { key: 'isFileSystemResource' },
	},
	{
		command: 'copyRelativeFilePath',
		group: '1_cutcopypaste',
		orchbee: { action: 'file-overlay.tab.copy-relative-path', kind: 'offered' },
		order: 0,
		title: 'Copy Relative Path',
		when: { key: 'isFileSystemResource' },
	},
	{
		command: 'breadcrumbs.copyPath',
		group: '1_cutcopypaste',
		orchbee: { kind: 'excluded', reason: 'Language services' },
		order: 100,
		title: 'Copy Breadcrumbs Path',
	},
	{
		command: 'markdown.showPreview',
		group: '1_open',
		orchbee: { action: 'file-overlay.tab.open-preview', kind: 'offered' },
		order: 0,
		title: 'Open Preview',
		when: { equals: 'markdown', key: 'resourceLangId' },
	},
	{
		command: 'workbench.action.browser.openFile',
		group: '1_open',
		orchbee: { kind: 'excluded', reason: 'The Integrated Browser' },
		order: 5,
		title: 'Open in Integrated Browser',
	},
	{
		command: 'workbench.action.reopenWithEditor',
		group: '1_open',
		orchbee: { action: 'file-overlay.tab.reopen-with', kind: 'offered' },
		order: 10,
		title: 'Reopen Editor With...',
		when: { key: 'activeEditorAvailableEditorIds' },
	},
	{
		command: 'workbench.action.browser.duplicateTab',
		group: '1_open',
		orchbee: { kind: 'excluded', reason: 'The Integrated Browser' },
		order: 20,
		title: 'Duplicate Tab',
	},
	{
		command: 'submenu:EditorTitleContextShare',
		group: '11_share',
		orchbee: { kind: 'excluded', reason: 'Share' },
		order: -1,
		title: 'Share',
	},
	{
		command: 'workbench.action.chat.attachFile',
		group: '2_chat',
		orchbee: { kind: 'excluded', reason: 'AI items' },
		order: 1,
		title: 'Add File to Chat',
	},
	{
		command: 'workbench.action.terminal.changeColor',
		group: '2_files',
		orchbee: { kind: 'excluded', reason: 'Terminals in the editor area' },
		order: 0,
		title: 'Change Color...',
	},
	{
		command: 'workbench.action.terminal.changeIcon',
		group: '2_files',
		orchbee: { kind: 'excluded', reason: 'Terminals in the editor area' },
		order: 0,
		title: 'Change Icon...',
	},
	{
		command: 'workbench.action.terminal.moveToTerminalPanel',
		group: '2_files',
		orchbee: { kind: 'excluded', reason: 'Terminals in the editor area' },
		order: 0,
		title: 'Move Terminal into Panel',
	},
	{
		command: 'workbench.action.terminal.rename',
		group: '2_files',
		orchbee: { kind: 'excluded', reason: 'Terminals in the editor area' },
		order: 0,
		title: 'Rename...',
	},
	{
		command: 'revealFileInOS',
		group: '2_files',
		orchbee: { action: 'file-overlay.tab.reveal-in-os', kind: 'offered' },
		order: 0,
		precondition: { not: { key: 'multipleEditorsSelectedInGroup' } },
		title: 'Reveal in File Explorer',
		when: {
			or: [
				{ equals: 'file', key: 'resourceScheme' },
				{ equals: 'vscodeUserData', key: 'resourceScheme' },
			],
		},
	},
	{
		command: 'workbench.action.terminal.sizeToContentWidth',
		group: '2_files',
		orchbee: { kind: 'excluded', reason: 'Terminals in the editor area' },
		order: 0,
		title: 'Toggle Size to Content Width',
	},
	{
		command: 'revealInExplorer',
		group: '2_files',
		orchbee: { action: 'file-overlay.tab.reveal-in-explorer', kind: 'offered' },
		order: 1,
		precondition: { not: { key: 'multipleEditorsSelectedInGroup' } },
		title: 'Reveal in Explorer View',
		when: { key: 'isFileSystemResource' },
	},
	{
		command: 'revealInExplorer',
		group: '2_files',
		orchbee: { kind: 'excluded', reason: 'The Agent Sessions window' },
		order: 1,
		title: 'Reveal in Files View',
	},
	{
		command: 'workbench.action.keepEditor',
		group: '3_preview',
		orchbee: { action: 'file-overlay.tab.keep', kind: 'offered' },
		order: 10,
		precondition: { not: { key: 'activeEditorIsNotPreview' } },
		title: 'Keep Open',
		when: { key: 'config.workbench.editor.enablePreview' },
	},
	{
		command: 'workbench.action.pinEditor',
		group: '3_preview',
		orchbee: { action: 'file-overlay.tab.pin', kind: 'offered' },
		order: 20,
		title: 'Pin',
		when: { not: { key: 'activeEditorIsPinned' } },
	},
	{
		command: 'workbench.action.unpinEditor',
		group: '3_preview',
		orchbee: { action: 'file-overlay.tab.unpin', kind: 'offered' },
		order: 20,
		title: 'Unpin',
		when: { key: 'activeEditorIsPinned' },
	},
	{
		command: 'workbench.action.addCanvasToSidebar',
		group: '4_canvas',
		orchbee: { kind: 'excluded', reason: 'The Agent Sessions window' },
		order: 10,
		title: 'Add to Sidebar',
	},
	{
		command: 'workbench.action.removeCanvasFromSidebar',
		group: '4_canvas',
		orchbee: { kind: 'excluded', reason: 'The Agent Sessions window' },
		order: 10,
		title: 'Remove from Sidebar',
	},
	{
		command: 'workbench.action.splitEditor',
		group: '5_split',
		orchbee: { kind: 'excluded', reason: 'Multiple editor groups' },
		order: 10,
		title: 'Split Down',
	},
	{
		command: 'workbench.action.splitEditor',
		group: '5_split',
		orchbee: { kind: 'excluded', reason: 'Multiple editor groups' },
		order: 10,
		title: 'Split Right',
	},
	{
		command: 'submenu:EditorSplitMoveSubmenu',
		group: '5_split',
		orchbee: { kind: 'excluded', reason: 'Multiple editor groups' },
		order: 15,
		title: 'Split & Move',
	},
	{
		command: 'workbench.action.moveEditorToNewWindow',
		group: '7_new_window',
		orchbee: { kind: 'excluded', reason: 'Multiple editor groups' },
		order: 10,
		title: 'Move into New Window',
	},
	{
		command: 'workbench.action.copyEditorToNewWindow',
		group: '7_new_window',
		orchbee: { kind: 'excluded', reason: 'Multiple editor groups' },
		order: 20,
		title: 'Copy into New Window',
	},
	{
		command: 'submenu:ChatWindowTerminalPosition',
		group: '9_chatWindow',
		orchbee: { kind: 'excluded', reason: 'The Agent Sessions window' },
		order: 1,
		title: 'Terminal Position',
	},
	{
		command: 'github.copilot.chat.copilotCLI.addFileReference',
		group: 'copilot',
		orchbee: { kind: 'excluded', reason: 'AI items' },
		order: 0,
		title: 'Add File to Copilot CLI',
	},
	{
		command: 'markdown.findAllFileReferences',
		group: '',
		orchbee: { kind: 'excluded', reason: 'Language services' },
		order: 0,
		title: 'Find File References',
	},
	{
		command: 'typescript.findAllFileReferences',
		group: '',
		orchbee: { kind: 'excluded', reason: 'Language services' },
		order: 0,
		title: 'Find File References',
	},
];

export const VSCODE_EDITOR_TITLE: readonly VSCodeMenuItem[] = [
	{
		command: 'workbench.action.toggleMaximizeEditorGroup',
		group: 'navigation',
		orchbee: { kind: 'excluded', reason: 'Expand and Restore, which end the row' },
		order: -10000,
		title: 'Unmaximize Group',
	},
	{
		command: 'workbench.action.compareEditor.previousChange',
		group: 'navigation',
		orchbee: { action: 'file-overlay.diff.go-to-previous-change', kind: 'content' },
		order: 10,
		title: 'Previous Change',
	},
	{
		command: 'workbench.action.compareEditor.nextChange',
		group: 'navigation',
		orchbee: { action: 'file-overlay.diff.go-to-next-change', kind: 'content' },
		order: 11,
		title: 'Next Change',
	},
	{
		command: 'workbench.action.compareEditor.swapSides',
		group: 'navigation',
		orchbee: { action: 'file-overlay.diff.swap-sides', kind: 'content' },
		order: 15,
		title: 'Swap Left and Right Side',
	},
	{
		command: 'workbench.action.reopenTextEditor',
		group: 'navigation',
		orchbee: { kind: 'excluded', reason: 'Custom editors' },
		order: 16,
		title: 'Reopen as Text',
	},
	{
		command: 'toggle.diff.ignoreTrimWhitespace',
		group: 'navigation',
		orchbee: { action: 'file-overlay.diff.toggle-whitespace', kind: 'content' },
		order: 20,
		title: 'Show Leading/Trailing Whitespace Differences',
	},
	{
		command: 'workbench.action.toggleSplitEditorInGroupLayout',
		group: 'navigation',
		orchbee: { kind: 'excluded', reason: 'Splitting an editor within its group' },
		order: 99999,
		title: 'Toggle Layout',
	},
	{
		command: 'workbench.action.splitEditor',
		group: 'navigation',
		orchbee: { kind: 'excluded', reason: 'Multiple editor groups' },
		order: 100000,
		title: 'Split Editor Down',
	},
	{
		command: 'workbench.action.splitEditor',
		group: 'navigation',
		orchbee: { kind: 'excluded', reason: 'Multiple editor groups' },
		order: 100000,
		title: 'Split Editor Right',
	},
	{
		command: 'workbench.action.lockEditorGroup',
		group: 'navigation',
		orchbee: { kind: 'excluded', reason: 'Multiple editor groups' },
		order: 999999,
		title: 'Lock Group',
	},
	{
		command: 'workbench.action.unlockEditorGroup',
		group: 'navigation',
		orchbee: { kind: 'excluded', reason: 'Multiple editor groups' },
		order: 999999,
		title: 'Unlock Group',
	},
	{
		command: 'workbench.action.closeActiveEditor',
		group: 'navigation',
		orchbee: { kind: 'excluded', reason: 'Hiding the tab row' },
		order: 1000000,
		title: 'Close',
	},
	{
		command: 'workbench.action.closeActiveEditor',
		group: 'navigation',
		orchbee: { kind: 'excluded', reason: 'Hiding the tab row' },
		order: 1000000,
		title: 'Close',
	},
	{
		command: 'workbench.action.unpinEditor',
		group: 'navigation',
		orchbee: { kind: 'excluded', reason: 'Hiding the tab row' },
		order: 1000000,
		title: 'Unpin',
	},
	{
		command: 'workbench.action.unpinEditor',
		group: 'navigation',
		orchbee: { kind: 'excluded', reason: 'Hiding the tab row' },
		order: 1000000,
		title: 'Unpin',
	},
	{
		command: 'submenu:DiffEditorViewSubmenu',
		group: '1_diff',
		orchbee: { action: 'file-overlay.diff.show-sides', kind: 'content' },
		order: 10,
		title: 'Diff View',
	},
	{
		command: 'toggle.diff.renderSideBySide',
		group: '1_diff',
		orchbee: { kind: 'excluded', reason: 'Custom editors' },
		order: 10,
		title: 'Inline View',
	},
	{
		command: 'workbench.action.showEditorsInGroup',
		group: '3_open',
		orchbee: { action: 'file-overlay.tab.show-recent', kind: 'offered' },
		order: 10,
		title: 'Show Opened Editors',
		when: { not: { key: 'editorPartModal' } },
	},
	{
		command: 'workbench.action.splitEditor',
		group: '4_split',
		orchbee: { kind: 'excluded', reason: 'The Agent Sessions window' },
		order: 10,
		title: 'Split Editor Down',
	},
	{
		command: 'workbench.action.splitEditor',
		group: '4_split',
		orchbee: { kind: 'excluded', reason: 'The Agent Sessions window' },
		order: 10,
		title: 'Split Editor Right',
	},
	{
		command: 'workbench.action.closeEditorsInGroup',
		group: '5_close',
		orchbee: { action: 'file-overlay.tab.close-all', kind: 'offered' },
		order: 10,
		title: 'Close All',
		when: { not: { key: 'editorPartModal' } },
	},
	{
		command: 'workbench.action.closeUnmodifiedEditors',
		group: '5_close',
		orchbee: { action: 'file-overlay.tab.close-saved', kind: 'offered' },
		order: 20,
		title: 'Close Saved',
		when: { not: { key: 'editorPartModal' } },
	},
	{
		command: 'workbench.action.toggleKeepEditors',
		group: '7_settings',
		orchbee: { action: 'file-overlay.preview-tabs.toggle', kind: 'offered' },
		order: 10,
		title: 'Enable Preview Editors',
		when: { not: { key: 'editorPartModal' } },
	},
	{
		command: 'workbench.action.toggleMaximizeEditorGroup',
		group: '8_group_operations',
		orchbee: { kind: 'excluded', reason: 'Multiple editor groups' },
		order: 5,
		title: 'Maximize Group',
	},
	{
		command: 'workbench.action.toggleMaximizeEditorGroup',
		group: '8_group_operations',
		orchbee: { kind: 'excluded', reason: 'Expand and Restore, which end the row' },
		order: 5,
		title: 'Unmaximize Group',
	},
	{
		command: 'workbench.action.toggleEditorGroupLock',
		group: '8_group_operations',
		orchbee: { kind: 'excluded', reason: 'Multiple editor groups' },
		order: 10,
		title: 'Lock Group',
	},
	{
		command: 'workbench.action.configureEditor',
		group: '9_configure',
		orchbee: { kind: 'excluded', reason: 'Editor settings' },
		order: 10,
		title: 'Configure Editors',
	},
];
