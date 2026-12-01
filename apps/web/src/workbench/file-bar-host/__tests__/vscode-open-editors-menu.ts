/**
 * VS Code's menu of its Open Editors, `MenuId.OpenEditorsContext`, transcribed from Visual Studio Code
 * (Code - OSS) at commit ef5ca45a6e545e4767e0117905ee9d6120b86e11.
 *
 * The items stand in VS Code's menu order. An item Orchbee offers names its Action and keeps VS
 * Code's `when` and `precondition` over the context keys below; every other item names the reason it
 * is left out.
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

import type { VSCodeMenuItem } from './vscode-menus';

/** The context keys the menu reads, by VS Code's names, each about the row the menu is for. */
export type VSCodeOpenEditorsMenuKey =
	| 'activeEditorAvailableEditorIds'
	| 'autoSaveAfterShortDelayContext'
	| 'isFileSystemResource'
	| 'listDoubleSelection'
	| 'dirtyEditorFocusedInOpenEditors'
	| 'groupFocusedInOpenEditors'
	| 'readonlyEditorFocusedInOpenEditors'
	| 'openEditorsSelectedFileOrUntitled'
	| 'resourceScheme'
	| 'resourceSelectedForCompare'
	| 'resourceSet';

const FILE_OR_UNTITLED = {
	or: [{ key: 'isFileSystemResource' }, { equals: 'untitled', key: 'resourceScheme' }],
} as const;

export const VSCODE_OPEN_EDITORS_CONTEXT: readonly VSCodeMenuItem<VSCodeOpenEditorsMenuKey>[] = [
	{
		command: 'explorer.openToSide',
		group: 'navigation',
		orchbee: { kind: 'excluded', reason: 'Multiple editor groups' },
		order: 10,
		title: 'Open to the Side',
	},
	{
		command: 'revealFileInOS',
		group: 'navigation',
		orchbee: { action: 'file-overlay.tab.reveal-in-os', kind: 'offered' },
		order: 20,
		title: 'Reveal in File Explorer',
		when: {
			or: [
				{ equals: 'file', key: 'resourceScheme' },
				{ equals: 'vscodeUserData', key: 'resourceScheme' },
			],
		},
	},
	{
		command: 'copyFilePath',
		group: '1_cutcopypaste',
		orchbee: { action: 'file-overlay.tab.copy-path', kind: 'offered' },
		order: 10,
		title: 'Copy Path',
		when: { key: 'isFileSystemResource' },
	},
	{
		command: 'copyRelativeFilePath',
		group: '1_cutcopypaste',
		orchbee: { action: 'file-overlay.tab.copy-relative-path', kind: 'offered' },
		order: 20,
		title: 'Copy Relative Path',
		when: { key: 'isFileSystemResource' },
	},
	{
		command: 'workbench.action.reopenWithEditor',
		group: '1_open',
		orchbee: { action: 'file-overlay.tab.reopen-with', kind: 'offered' },
		order: 10,
		title: 'Reopen Editor With...',
		when: {
			and: [
				{ key: 'activeEditorAvailableEditorIds' },
				{ not: { key: 'groupFocusedInOpenEditors' } },
			],
		},
	},
	{
		command: 'workbench.action.files.save',
		group: '2_save',
		orchbee: { action: 'file-overlay.tab.save', kind: 'offered' },
		order: 10,
		precondition: { key: 'dirtyEditorFocusedInOpenEditors' },
		title: 'Save',
		when: {
			or: [
				{ equals: 'untitled', key: 'resourceScheme' },
				{
					and: [
						{ not: { key: 'groupFocusedInOpenEditors' } },
						{ not: { key: 'readonlyEditorFocusedInOpenEditors' } },
						{ not: { key: 'autoSaveAfterShortDelayContext' } },
					],
				},
			],
		},
	},
	{
		command: 'workbench.action.files.revert',
		group: '2_save',
		orchbee: { action: 'file-overlay.tab.revert', kind: 'offered' },
		order: 20,
		precondition: { key: 'dirtyEditorFocusedInOpenEditors' },
		title: 'Revert File',
		when: {
			and: [
				{ not: { key: 'groupFocusedInOpenEditors' } },
				{ not: { key: 'readonlyEditorFocusedInOpenEditors' } },
				{ not: { equals: 'untitled', key: 'resourceScheme' } },
				{ not: { key: 'autoSaveAfterShortDelayContext' } },
			],
		},
	},
	{
		command: 'workbench.files.action.saveAllInGroup',
		group: '2_save',
		orchbee: { kind: 'excluded', reason: 'Rows of editor groups' },
		order: 30,
		title: 'Save All',
	},
	{
		command: 'workbench.files.action.compareWithSaved',
		group: '3_compare',
		orchbee: { action: 'file-overlay.tab.compare-with-saved', kind: 'offered' },
		order: 10,
		precondition: { key: 'dirtyEditorFocusedInOpenEditors' },
		title: 'Compare with Saved',
		when: {
			and: [
				{ key: 'isFileSystemResource' },
				{ not: { key: 'autoSaveAfterShortDelayContext' } },
				{ not: { key: 'listDoubleSelection' } },
			],
		},
	},
	{
		command: 'compareFiles',
		group: '3_compare',
		orchbee: { action: 'file-overlay.tab.compare-with-selected', kind: 'offered' },
		order: 20,
		title: 'Compare with Selected',
		when: {
			and: [
				{ key: 'resourceSet' },
				{ key: 'resourceSelectedForCompare' },
				FILE_OR_UNTITLED,
				{ not: { key: 'listDoubleSelection' } },
			],
		},
	},
	{
		command: 'compareSelected',
		group: '3_compare',
		orchbee: { action: 'file-overlay.tab.compare-selected', kind: 'offered' },
		order: 30,
		title: 'Compare Selected',
		when: {
			and: [
				{ key: 'resourceSet' },
				{ key: 'listDoubleSelection' },
				{ key: 'openEditorsSelectedFileOrUntitled' },
			],
		},
	},
	{
		command: 'selectForCompare',
		group: '3_compare',
		orchbee: { action: 'file-overlay.tab.select-for-compare', kind: 'offered' },
		order: 30,
		title: 'Select for Compare',
		when: {
			and: [{ key: 'resourceSet' }, FILE_OR_UNTITLED, { not: { key: 'listDoubleSelection' } }],
		},
	},
	{
		command: 'workbench.action.closeActiveEditor',
		group: '4_close',
		orchbee: { action: 'file-overlay.tab.close', kind: 'offered' },
		order: 10,
		title: 'Close',
		when: { not: { key: 'groupFocusedInOpenEditors' } },
	},
	{
		command: 'workbench.action.closeOtherEditors',
		group: '4_close',
		orchbee: { action: 'file-overlay.tab.close-others', kind: 'offered' },
		order: 20,
		title: 'Close Others',
		when: { not: { key: 'groupFocusedInOpenEditors' } },
	},
	{
		command: 'workbench.action.closeUnmodifiedEditors',
		group: '4_close',
		orchbee: { action: 'file-overlay.tab.close-saved', kind: 'offered' },
		order: 30,
		title: 'Close Saved',
	},
	{
		command: 'workbench.action.closeEditorsInGroup',
		group: '4_close',
		orchbee: { action: 'file-overlay.tab.close-all', kind: 'offered' },
		order: 40,
		title: 'Close All',
	},
];
