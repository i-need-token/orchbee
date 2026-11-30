import {
	fileExplorerMessages,
	markdownPreviewMessages,
	type MessageDescriptor,
} from '@orchbee/i18n';

import { FILE_EXPLORER_ACTION_IDS } from '../../file-explorer-actions';

/**
 * A command of the Explorer's context menu, named after the VS Code command it stands for:
 * `new-file` is `explorer.newFile`, `new-folder` is `explorer.newFolder`, `open-to-side` is
 * `explorer.openToSide`, `open-preview` is `markdown.showPreview`, `open-in-terminal` is
 * `openInIntegratedTerminal`, `open-timeline` is `files.openTimeline`, `cut`, `copy` and `paste` are
 * `filesExplorer.cut`, `filesExplorer.copy` and `filesExplorer.paste`, `download` is
 * `explorer.download`, `copy-path` is
 * `copyFilePath`, `copy-relative-path` is `copyRelativeFilePath`, `find-in-folder` is
 * `filesExplorer.findInFolder`, `rename` is `renameFile`, `delete`
 * is `moveFileToTrash`, `delete-permanently` is `deleteFile` and `reveal-in-os` is
 * `revealFileInOS`. `insert-paths`, Insert Path into Terminal, is Orchbee's own.
 */
export type ExplorerMenuCommand =
	| 'copy'
	| 'copy-path'
	| 'copy-relative-path'
	| 'cut'
	| 'delete'
	| 'delete-permanently'
	| 'download'
	| 'find-in-folder'
	| 'insert-paths'
	| 'new-file'
	| 'new-folder'
	| 'open-in-terminal'
	| 'open-preview'
	| 'open-timeline'
	| 'open-to-side'
	| 'paste'
	| 'rename'
	| 'reveal-in-os';

/**
 * What a menu is for: a file's row, a folder's, or the empty space below the rows, which stands for
 * the root, as in VS Code.
 */
export type ExplorerMenuTarget = 'file' | 'folder' | 'root';

/** The Action each command runs, and the title the Action and its menu row show. */
export const EXPLORER_MENU_COMMANDS = {
	copy: { actionId: FILE_EXPLORER_ACTION_IDS.copy, title: fileExplorerMessages.copy },
	'copy-path': {
		actionId: FILE_EXPLORER_ACTION_IDS.copyPath,
		title: fileExplorerMessages.copyPath,
	},
	'copy-relative-path': {
		actionId: FILE_EXPLORER_ACTION_IDS.copyRelativePath,
		title: fileExplorerMessages.copyRelativePath,
	},
	cut: { actionId: FILE_EXPLORER_ACTION_IDS.cut, title: fileExplorerMessages.cut },
	delete: { actionId: FILE_EXPLORER_ACTION_IDS.trash, title: fileExplorerMessages.delete },
	'delete-permanently': {
		actionId: FILE_EXPLORER_ACTION_IDS.deletePermanently,
		title: fileExplorerMessages.deletePermanently,
	},
	download: { actionId: FILE_EXPLORER_ACTION_IDS.download, title: fileExplorerMessages.download },
	'find-in-folder': {
		actionId: FILE_EXPLORER_ACTION_IDS.findInFolder,
		title: fileExplorerMessages.findInFolder,
	},
	'insert-paths': {
		actionId: FILE_EXPLORER_ACTION_IDS.insertPaths,
		title: fileExplorerMessages.insertPaths,
	},
	'new-file': { actionId: FILE_EXPLORER_ACTION_IDS.newFile, title: fileExplorerMessages.newFile },
	'new-folder': {
		actionId: FILE_EXPLORER_ACTION_IDS.newFolder,
		title: fileExplorerMessages.newFolder,
	},
	'open-in-terminal': {
		actionId: FILE_EXPLORER_ACTION_IDS.openInTerminal,
		title: fileExplorerMessages.openInTerminal,
	},
	'open-preview': {
		actionId: FILE_EXPLORER_ACTION_IDS.openPreview,
		title: markdownPreviewMessages.openPreview,
	},
	'open-timeline': {
		actionId: FILE_EXPLORER_ACTION_IDS.openTimeline,
		title: fileExplorerMessages.openTimeline,
	},
	'open-to-side': {
		actionId: FILE_EXPLORER_ACTION_IDS.openToSide,
		title: fileExplorerMessages.openToSide,
	},
	paste: { actionId: FILE_EXPLORER_ACTION_IDS.paste, title: fileExplorerMessages.paste },
	rename: { actionId: FILE_EXPLORER_ACTION_IDS.rename, title: fileExplorerMessages.rename },
	'reveal-in-os': {
		actionId: FILE_EXPLORER_ACTION_IDS.revealInOS,
		title: fileExplorerMessages.revealInOS,
	},
} as const satisfies Readonly<
	Record<ExplorerMenuCommand, { readonly actionId: string; readonly title: MessageDescriptor }>
>;

/**
 * The Explorer's context menu for a target, group by group, as VS Code's shows the commands Orchbee
 * offers at its default settings: New File and New Folder for a folder or the root, Open Preview for
 * a Markdown file and Open to the Side for any file, Reveal in File Explorer in Desktop, and Open in
 * Integrated Terminal; Find in Folder for a folder or the root; Open Timeline; Cut and Copy for an
 * item and Paste for a folder or the root; Download in a Desktop window of another machine;
 * Copy Path and Copy Relative Path; then Rename and Delete for an item. VS Code sorts the
 * groups by its menu rule, `navigation` first and then by name. Insert Path into Terminal follows
 * VS Code's terminal commands in their group. With `alternative`, Alt held as the menu opens, or
 * Shift off a Mac, Delete gives its place to Delete Permanently, VS Code's alternative command.
 */
export function explorerMenu(
	target: ExplorerMenuTarget,
	alternative: boolean,
): readonly (readonly ExplorerMenuCommand[])[] {
	const terminal: readonly ExplorerMenuCommand[] = ['open-in-terminal', 'insert-paths'];
	const navigation: readonly ExplorerMenuCommand[] =
		target === 'file'
			? ['open-preview', 'open-to-side', 'reveal-in-os', ...terminal]
			: ['new-file', 'new-folder', 'reveal-in-os', ...terminal];
	const cutCopyPaste: Readonly<Record<ExplorerMenuTarget, readonly ExplorerMenuCommand[]>> = {
		file: ['cut', 'copy'],
		folder: ['cut', 'copy', 'paste'],
		root: ['paste'],
	};
	const copyPath: readonly ExplorerMenuCommand[] = ['copy-path', 'copy-relative-path'];
	const search: readonly (readonly ExplorerMenuCommand[])[] =
		target === 'file' ? [] : [['find-in-folder']];
	const groups: readonly (readonly ExplorerMenuCommand[])[] = [
		navigation,
		...search,
		['open-timeline'],
		cutCopyPaste[target],
		['download'],
		copyPath,
	];
	if (target === 'root') return groups;
	return [...groups, ['rename', alternative ? 'delete-permanently' : 'delete']];
}
