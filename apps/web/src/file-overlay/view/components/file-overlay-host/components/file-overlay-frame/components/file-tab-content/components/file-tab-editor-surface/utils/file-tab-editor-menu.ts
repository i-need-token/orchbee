import { codeEditorMessages, sourceControlMessages, type MessageDescriptor } from '@orchbee/i18n';

/** VS Code's Git commands on the changes a diff's selections touch. */
export type FileTabRangeCommand =
	| 'git.revertSelectedRanges'
	| 'git.stageSelectedRanges'
	| 'git.unstageSelectedRanges';

/** A command the editor's menu shows, by VS Code's identity for it. */
export type FileTabEditorMenuCommand =
	| 'editor.action.changeAll'
	| 'editor.action.clipboardCopyAction'
	| 'editor.action.clipboardCutAction'
	| 'editor.action.clipboardPasteAction'
	| 'editor.action.formatDocument'
	| 'workbench.action.showCommands'
	| FileTabRangeCommand;

/** What decides the menu's items as it opens. */
export interface FileTabEditorMenuFacts {
	/** Whether the editor offers Change All Occurrences, which needs it to take edits and the keys. */
	readonly changeAll: boolean;
	/** The version of the file on the right of a Git diff, while the menu is that side's; else null. */
	readonly diffVersion: 'index' | 'workingTree' | null;
	/** Whether the editor offers Format Document, which needs a text that takes edits and a formatter. */
	readonly format: boolean;
	/** Whether the editor takes edits. */
	readonly writable: boolean;
}

/**
 * Each item's label: VS Code's own, except at Command Palette's place, which names Action search,
 * the palette's counterpart.
 */
export const FILE_TAB_EDITOR_MENU_LABELS: Readonly<
	Record<FileTabEditorMenuCommand, MessageDescriptor>
> = {
	'editor.action.changeAll': codeEditorMessages.changeAll,
	'editor.action.clipboardCopyAction': codeEditorMessages.copy,
	'editor.action.clipboardCutAction': codeEditorMessages.cut,
	'editor.action.clipboardPasteAction': codeEditorMessages.paste,
	'editor.action.formatDocument': codeEditorMessages.formatDocument,
	'git.revertSelectedRanges': sourceControlMessages.revertSelectedRanges,
	'git.stageSelectedRanges': sourceControlMessages.stageSelectedRanges,
	'git.unstageSelectedRanges': sourceControlMessages.unstageSelectedRanges,
	'workbench.action.showCommands': codeEditorMessages.searchActions,
};

/** The range commands VS Code shows for the version of the file on the right of a diff. */
const RANGE_COMMANDS: Readonly<Record<'index' | 'workingTree', readonly FileTabRangeCommand[]>> = {
	index: ['git.unstageSelectedRanges'],
	workingTree: ['git.stageSelectedRanges', 'git.revertSelectedRanges'],
};

/**
 * The editor's menu as VS Code's editor context menu shows the items Orchbee offers: by VS Code's
 * groups in its order, each item where VS Code shows it, Cut and Paste only where the editor takes
 * edits, and the range commands on the right side of a Git diff. Command Palette's place opens Action
 * search on Actions.
 */
export function fileTabEditorMenuGroups({
	changeAll,
	diffVersion,
	format,
	writable,
}: FileTabEditorMenuFacts): readonly (readonly FileTabEditorMenuCommand[])[] {
	const groups: readonly (readonly FileTabEditorMenuCommand[])[] = [
		[
			...(changeAll ? (['editor.action.changeAll'] as const) : []),
			...(format ? (['editor.action.formatDocument'] as const) : []),
		],
		diffVersion === null ? [] : RANGE_COMMANDS[diffVersion],
		writable
			? [
					'editor.action.clipboardCutAction',
					'editor.action.clipboardCopyAction',
					'editor.action.clipboardPasteAction',
				]
			: ['editor.action.clipboardCopyAction'],
		['workbench.action.showCommands'],
	];
	return groups.filter((group) => group.length > 0);
}
