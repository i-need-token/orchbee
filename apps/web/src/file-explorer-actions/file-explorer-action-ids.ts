import type { ActionSignature } from '@orchbee/actions';

/**
 * The Explorer's Actions. The Explorer registers them in its own scope while it shows, where they act
 * on its rows as VS Code's Explorer commands do. The Workbench's shortcut table binds their keys, so
 * the ids live apart from the Explorer, whose code loads with the File Bar.
 */
export const FILE_EXPLORER_ACTION_IDS = {
	collapseFolders: 'file-explorer.folders.collapse',
	compareSelected: 'file-explorer.items.compare',
	compareWithSelected: 'file-explorer.item.compare-with-selected',
	copy: 'file-explorer.items.copy',
	copyPath: 'file-explorer.path.copy',
	copyRelativePath: 'file-explorer.relative-path.copy',
	cut: 'file-explorer.items.cut',
	deletePermanently: 'file-explorer.items.delete',
	download: 'file-explorer.items.download',
	findInFolder: 'file-explorer.folder.find',
	insertPaths: 'file-explorer.paths.insert',
	newFile: 'file-explorer.file.new',
	newFolder: 'file-explorer.folder.new',
	openInBrowser: 'file-explorer.file.open-in-browser',
	openInTerminal: 'file-explorer.terminal.open',
	openPreview: 'file-explorer.file.open-preview',
	openTimeline: 'file-explorer.timeline.open',
	openToSide: 'file-explorer.file.open-to-side',
	openWith: 'file-explorer.file.open-with',
	paste: 'file-explorer.items.paste',
	redo: 'file-explorer.operation.redo',
	refresh: 'file-explorer.tree.refresh',
	rename: 'file-explorer.item.rename',
	revealInOS: 'file-explorer.items.reveal-in-os',
	selectForCompare: 'file-explorer.item.select-for-compare',
	showInGitGraph: 'file-explorer.item.show-in-git-graph',
	trash: 'file-explorer.items.trash',
	undo: 'file-explorer.operation.undo',
} as const;

/** Each Action runs without input: a row's commands act on the Explorer's selection and focus. */
export interface FileExplorerActionCatalog {
	readonly [FILE_EXPLORER_ACTION_IDS.collapseFolders]: ActionSignature<void>;
	readonly [FILE_EXPLORER_ACTION_IDS.compareSelected]: ActionSignature<void>;
	readonly [FILE_EXPLORER_ACTION_IDS.compareWithSelected]: ActionSignature<void>;
	readonly [FILE_EXPLORER_ACTION_IDS.copy]: ActionSignature<void>;
	readonly [FILE_EXPLORER_ACTION_IDS.copyPath]: ActionSignature<void>;
	readonly [FILE_EXPLORER_ACTION_IDS.copyRelativePath]: ActionSignature<void>;
	readonly [FILE_EXPLORER_ACTION_IDS.cut]: ActionSignature<void>;
	readonly [FILE_EXPLORER_ACTION_IDS.deletePermanently]: ActionSignature<void>;
	readonly [FILE_EXPLORER_ACTION_IDS.download]: ActionSignature<void>;
	readonly [FILE_EXPLORER_ACTION_IDS.findInFolder]: ActionSignature<void>;
	readonly [FILE_EXPLORER_ACTION_IDS.insertPaths]: ActionSignature<void>;
	readonly [FILE_EXPLORER_ACTION_IDS.newFile]: ActionSignature<void>;
	readonly [FILE_EXPLORER_ACTION_IDS.newFolder]: ActionSignature<void>;
	readonly [FILE_EXPLORER_ACTION_IDS.openInBrowser]: ActionSignature<void>;
	readonly [FILE_EXPLORER_ACTION_IDS.openInTerminal]: ActionSignature<void>;
	readonly [FILE_EXPLORER_ACTION_IDS.openPreview]: ActionSignature<void>;
	readonly [FILE_EXPLORER_ACTION_IDS.openTimeline]: ActionSignature<void>;
	readonly [FILE_EXPLORER_ACTION_IDS.openToSide]: ActionSignature<void>;
	readonly [FILE_EXPLORER_ACTION_IDS.openWith]: ActionSignature<void>;
	readonly [FILE_EXPLORER_ACTION_IDS.paste]: ActionSignature<void>;
	readonly [FILE_EXPLORER_ACTION_IDS.redo]: ActionSignature<void>;
	readonly [FILE_EXPLORER_ACTION_IDS.refresh]: ActionSignature<void>;
	readonly [FILE_EXPLORER_ACTION_IDS.rename]: ActionSignature<void>;
	readonly [FILE_EXPLORER_ACTION_IDS.revealInOS]: ActionSignature<void>;
	readonly [FILE_EXPLORER_ACTION_IDS.selectForCompare]: ActionSignature<void>;
	readonly [FILE_EXPLORER_ACTION_IDS.showInGitGraph]: ActionSignature<void>;
	readonly [FILE_EXPLORER_ACTION_IDS.trash]: ActionSignature<void>;
	readonly [FILE_EXPLORER_ACTION_IDS.undo]: ActionSignature<void>;
}

/** VS Code's New File and New Folder, which the Workbench registers too for the shown Workspace. */
export type ExplorerCreateActionCatalog = Pick<
	FileExplorerActionCatalog,
	(typeof FILE_EXPLORER_ACTION_IDS)['newFile' | 'newFolder']
>;
