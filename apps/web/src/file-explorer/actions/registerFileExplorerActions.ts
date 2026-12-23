import {
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionAvailabilityContext,
	type ActionDisposable,
	type ActionExecutionContext,
	type ActionResult,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import {
	fileExplorerMessages,
	gitGraphMessages,
	markdownPreviewMessages,
	workbenchMessages,
} from '@orchbee/i18n';

import {
	FILE_EXPLORER_ACTION_IDS,
	type FileExplorerActionCatalog,
} from '../../file-explorer-actions';
import type { FileOverlayOpenFile } from '../../file-overlay';
import { searchFolderIncludes } from '../../file-search';
import {
	filePathKey,
	filePathParent,
	relativeFilePath,
	type DesktopLocalFileHost,
	type FilePathRules,
	type FileResource,
	type FileWorkspaceSession,
} from '../../file-session';
import { isMarkdownPath } from '../../markdown-preview';
import { canOpenExplorerItem } from '../model/canOpenExplorerItem';
import type { ExplorerItem } from '../model/explorer-item';
import { explorerContext } from '../model/explorerContext';
import type { ExplorerTree, ExplorerTreeState } from '../model/ExplorerTree';
import { focusedExplorerItem } from '../model/focusedExplorerItem';
import { hasExpandedFolder } from '../model/hasExpandedFolder';
import type { ExplorerClipboard } from '../types/explorer-clipboard';
import type { ExplorerOpenGitGraph } from '../types/explorer-open-git-graph';
import type { ExplorerOpenTimeline } from '../types/explorer-open-timeline';
import type { ExplorerTerminalPaths, ExplorerTerminals } from '../types/explorer-terminals';

const VIEW_CATEGORY = { id: 'view', title: workbenchMessages.actionCategoryView };
const ENABLED: ActionAvailability = { kind: 'enabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };
const TREE_CHANGED: ActionResult<void> = { code: 'explorer-tree-changed', kind: 'blocked' };

type ShownTree = Extract<ExplorerTreeState, { readonly kind: 'tree' }>;

interface FileExplorerActionsOptions {
	/** Where Copy Path and Copy Relative Path write. */
	readonly clipboard: ExplorerClipboard;
	/** Shows the Search view searching files to include: where Find in Folder searches. */
	readonly findInFolders: (includes: string) => void;
	/** This computer's file manager, where Reveal in File Explorer shows items; null offers none. */
	readonly localFileHost: DesktopLocalFileHost | null;
	/** Opens a file in the file overlay, where Open to the Side opens the files and Open Preview one. */
	readonly openFile: FileOverlayOpenFile;
	/** Shows an item's history in the Git graph; null offers none. */
	readonly openGitGraph: ExplorerOpenGitGraph | null;
	/** Shows and pins an item's timeline; null offers none. */
	readonly openTimeline: ExplorerOpenTimeline | null;
	/** The Explorer's own scope. */
	readonly scope: ActionScope;
	/** The Workspace whose overlay the Explorer's files open in; null while there is none. */
	readonly session: FileWorkspaceSession | null;
	/** Where Open in Integrated Terminal opens Tabs and Insert Path into Terminal types. */
	readonly terminals: ExplorerTerminals;
	/** The tree the Actions act on; null while there is none. */
	readonly tree: ExplorerTree | null;
	/** The adapter the Actions register through, which alone runs them. */
	readonly typedRuntime: TypedActionRuntime<FileExplorerActionCatalog>;
}

/** Whether a request can carry the item's path, which a name the machine cannot spell loses. */
function isNameable(item: ExplorerItem): boolean {
	return item.entry?.unrepresentable !== true;
}

/** The folder a terminal opens at for an item: a folder itself, a file's folder. */
function terminalDirectory(item: ExplorerItem, rules: FilePathRules): string | null {
	if (!item.directory) return filePathParent(item.path, rules);
	return isNameable(item) ? item.path : null;
}

/**
 * The directories VS Code's Open in Integrated Terminal opens terminals at: each folder and each
 * file's folder, once, in row order.
 */
function terminalDirectories(
	items: readonly ExplorerItem[],
	rules: FilePathRules,
): readonly string[] {
	const directories = new Map<string, string>();
	for (const item of items) {
		const directory = terminalDirectory(item, rules);
		if (directory === null) continue;
		const key = filePathKey(directory, rules);
		if (!directories.has(key)) directories.set(key, directory);
	}
	return [...directories.values()];
}

/** The paths Copy Path copies, for the shell of the machine that holds them. */
function terminalPaths(
	items: readonly ExplorerItem[],
	rules: FilePathRules,
): ExplorerTerminalPaths {
	return {
		paths: items.filter(isNameable).map((item) => item.path),
		platform: rules.os === 'windows' ? 'windows' : 'posix',
	};
}

/** Whether the item is a file whose Markdown preview the overlay can open. */
function isMarkdownItem(item: ExplorerItem): boolean {
	return canOpenExplorerItem(item) && isMarkdownPath(item.path);
}

/** The folders VS Code's Find in Folder searches: each folder, and each file's. */
function searchedFolders(items: readonly ExplorerItem[], rules: FilePathRules): readonly string[] {
	return items
		.map((item) => (item.directory ? item.path : filePathParent(item.path, rules)))
		.filter((folder) => folder !== null);
}

/**
 * The Explorer's Actions: its title Actions, Refresh Explorer and Collapse Folders in Explorer, and
 * its rows' commands, which act on what VS Code's Explorer commands act on, the selected rows or the
 * focused one. The rows' commands stay out of Action search, as VS Code's command palette offers
 * them only for the active editor's file. Reveal in File Explorer exists only with this computer's
 * file manager. Insert Path into Terminal is Orchbee's own.
 */
export function registerFileExplorerActions({
	clipboard,
	findInFolders,
	localFileHost,
	openFile,
	openGitGraph,
	openTimeline,
	scope,
	session,
	terminals,
	tree,
	typedRuntime,
}: FileExplorerActionsOptions): readonly ActionDisposable[] {
	const execution = {
		concurrency: 'parallel',
		concurrencyKey: () => 'file-explorer',
		mode: 'foreground',
	} as const;
	const shownTree = (): ShownTree | null => (tree?.state.kind === 'tree' ? tree.state : null);
	const rowAvailability = (context: ActionAvailabilityContext): ActionAvailability =>
		context.source === 'command-surface' || shownTree() === null ? HIDDEN : ENABLED;
	const copy = async (
		pathOf: (item: ExplorerItem, shown: ShownTree) => string,
	): Promise<ActionResult<void>> => {
		const shown = shownTree();
		if (shown === null) return TREE_CHANGED;
		const text = explorerContext(shown)
			.map((item) => pathOf(item, shown))
			.join(clipboard.lineBreak);
		try {
			await clipboard.writeText(text);
		} catch {
			return { failure: { code: 'clipboard-write-failed' }, kind: 'failed' };
		}
		return { kind: 'completed' };
	};
	/** Shows more of one item, the one the command was asked for on, whatever else is selected. */
	const openItem = (
		context: ActionExecutionContext,
		show: (item: ExplorerItem, resource: FileResource) => void,
	): ActionResult<void> => {
		const shown = shownTree();
		if (shown === null) return TREE_CHANGED;
		const item = focusedExplorerItem(shown.model) ?? explorerContext(shown)[0];
		if (item === undefined || !isNameable(item)) return { kind: 'unchanged' };
		context.markCommitted();
		show(item, { key: filePathKey(item.path, shown.rules), path: item.path });
		return { kind: 'completed' };
	};
	const open = (item: ExplorerItem, shown: ShownTree, workspaceId: string, focus: boolean) =>
		openFile(
			{
				focus,
				preview: false,
				resource: { key: filePathKey(item.path, shown.rules), path: item.path },
				workspaceId,
			},
			{ scope, source: 'programmatic' },
		).completion;
	return [
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution,
				// A root that cannot be listed refreshes too, which retries it, and so does one whose
				// first listing runs, as VS Code's Refresh stays enabled while the title shows. A find
				// that filters the tree disables it, as VS Code's `ExplorerFindProviderActive` does.
				getAvailability: () => ({
					kind:
						tree?.filtering !== true &&
						(tree?.state.kind === 'opening' ||
							tree?.state.kind === 'tree' ||
							tree?.state.kind === 'unresolved')
							? 'enabled'
							: 'disabled',
				}),
				handler: {
					execute: (context) => {
						context.markCommitted();
						tree?.refresh();
						return { kind: 'completed' };
					},
				},
				// VS Code parity: workbench.files.action.refreshFilesExplorer.
				id: FILE_EXPLORER_ACTION_IDS.refresh,
				input: noActionInput,
				title: fileExplorerMessages.refresh,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution,
				getAvailability: () => {
					const shown = shownTree();
					return {
						kind: shown !== null && hasExpandedFolder(shown.model) ? 'enabled' : 'disabled',
					};
				},
				handler: {
					execute: (context) => {
						context.markCommitted();
						shownTree()?.model.collapseAll();
						return { kind: 'completed' };
					},
				},
				// VS Code parity: workbench.files.action.collapseExplorerFolders.
				id: FILE_EXPLORER_ACTION_IDS.collapseFolders,
				input: noActionInput,
				title: fileExplorerMessages.collapse,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution,
				getAvailability: rowAvailability,
				handler: {
					// The overlay has one group, so the files open pinned there with the keys, the first
					// active and the others after it, as VS Code opens them in the group to the side.
					execute: async (context) => {
						const shown = shownTree();
						if (shown === null || session === null) return TREE_CHANGED;
						const files = explorerContext(shown).filter(canOpenExplorerItem);
						const [first] = files;
						if (first === undefined) return { kind: 'unchanged' };
						context.markCommitted();
						if (files.length > 1) {
							for (const file of files) {
								const result = await open(file, shown, session.workspaceId, false);
								if (result.kind !== 'completed' && result.kind !== 'unchanged') return result;
							}
						}
						return open(first, shown, session.workspaceId, true);
					},
				},
				// VS Code parity: explorer.openToSide.
				id: FILE_EXPLORER_ACTION_IDS.openToSide,
				input: noActionInput,
				title: fileExplorerMessages.openToSide,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution,
				// VS Code offers it while the focused row is a Markdown file's.
				getAvailability: (context) => {
					const shown = shownTree();
					if (shown === null || rowAvailability(context).kind === 'hidden') return HIDDEN;
					const focused = focusedExplorerItem(shown.model);
					return focused !== null && isMarkdownItem(focused) ? ENABLED : HIDDEN;
				},
				handler: {
					execute: (context) => {
						const shown = shownTree();
						if (shown === null || session === null) return TREE_CHANGED;
						// VS Code previews each selected file in its one preview, which stays on the last.
						const file = explorerContext(shown).filter(isMarkdownItem).at(-1);
						if (file === undefined) return { kind: 'unchanged' };
						context.markCommitted();
						const resource = { key: filePathKey(file.path, shown.rules), path: file.path };
						return openFile(
							{
								focus: true,
								markdownPreview: { kind: 'markdown-preview', locked: false, resource },
								preview: false,
								terminal: session.terminal,
								workspaceId: session.workspaceId,
							},
							{ scope, source: 'programmatic' },
						).completion;
					},
				},
				// VS Code parity: markdown.showPreview.
				id: FILE_EXPLORER_ACTION_IDS.openPreview,
				input: noActionInput,
				title: markdownPreviewMessages.openPreview,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				// One run opens all its Tabs before the next one starts.
				execution: {
					concurrency: 'serialize',
					concurrencyKey: () => 'file-explorer-terminal-tabs',
					mode: 'foreground',
				},
				getAvailability: rowAvailability,
				handler: {
					// A Tab at each directory in row order, in the Workspace whose tree holds them, each
					// selected with the keys as New Tab selects one, so the last one keeps them.
					execute: async (context) => {
						const shown = shownTree();
						if (shown === null || session === null) return TREE_CHANGED;
						const directories = terminalDirectories(explorerContext(shown), shown.rules);
						if (directories.length === 0) return { kind: 'unchanged' };
						context.markCommitted();
						for (const cwd of directories) {
							const result = await terminals.openTab(context, {
								cwd,
								workspaceId: session.workspaceId,
							});
							if (result.kind !== 'completed' && result.kind !== 'unchanged') return result;
						}
						return { kind: 'completed' };
					},
				},
				// VS Code parity: openInIntegratedTerminal.
				id: FILE_EXPLORER_ACTION_IDS.openInTerminal,
				input: noActionInput,
				title: fileExplorerMessages.openInTerminal,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution,
				// VS Code's key acts only while a folder's row has focus; its menu shows the command for
				// a folder or the root.
				getAvailability: (context) => {
					const shown = shownTree();
					if (shown === null || rowAvailability(context).kind === 'hidden') return HIDDEN;
					if (context.source !== 'keyboard') return ENABLED;
					return focusedExplorerItem(shown.model)?.directory === true ? ENABLED : HIDDEN;
				},
				handler: {
					execute: (context) => {
						const shown = shownTree();
						if (shown === null) return TREE_CHANGED;
						context.markCommitted();
						const folders = searchedFolders(explorerContext(shown), shown.rules);
						findInFolders(searchFolderIncludes(folders, shown.root, shown.rules));
						return { kind: 'completed' };
					},
				},
				// VS Code parity: filesExplorer.findInFolder.
				id: FILE_EXPLORER_ACTION_IDS.findInFolder,
				input: noActionInput,
				title: fileExplorerMessages.findInFolder,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution,
				getAvailability: (context) => {
					const shown = shownTree();
					if (shown === null || rowAvailability(context).kind === 'hidden') return HIDDEN;
					return terminals.insertPathsAvailability(
						terminalPaths(explorerContext(shown), shown.rules),
					);
				},
				handler: {
					// As a drop of the rows on the current terminal types their paths.
					execute: (context) => {
						const shown = shownTree();
						if (shown === null) return TREE_CHANGED;
						const paths = terminalPaths(explorerContext(shown), shown.rules);
						if (paths.paths.length === 0) return { kind: 'unchanged' };
						context.markCommitted();
						return terminals.insertPaths(context, paths);
					},
				},
				id: FILE_EXPLORER_ACTION_IDS.insertPaths,
				input: noActionInput,
				title: fileExplorerMessages.insertPaths,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution,
				getAvailability: (context) => (openTimeline === null ? HIDDEN : rowAvailability(context)),
				handler: {
					execute: (context) =>
						openTimeline === null
							? TREE_CHANGED
							: openItem(context, ({ directory }, resource) =>
									openTimeline({ directory, resource }),
								),
				},
				// VS Code parity: files.openTimeline.
				id: FILE_EXPLORER_ACTION_IDS.openTimeline,
				input: noActionInput,
				title: fileExplorerMessages.openTimeline,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution,
				getAvailability: (context) => (openGitGraph === null ? HIDDEN : rowAvailability(context)),
				handler: {
					execute: (context) =>
						openGitGraph === null
							? TREE_CHANGED
							: openItem(context, (_, resource) => openGitGraph(resource)),
				},
				id: FILE_EXPLORER_ACTION_IDS.showInGitGraph,
				input: noActionInput,
				title: gitGraphMessages.showIn,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution,
				getAvailability: rowAvailability,
				handler: { execute: () => copy((item) => item.path) },
				// VS Code parity: copyFilePath.
				id: FILE_EXPLORER_ACTION_IDS.copyPath,
				input: noActionInput,
				title: fileExplorerMessages.copyPath,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution,
				getAvailability: rowAvailability,
				handler: {
					execute: () =>
						copy((item, shown) => relativeFilePath(item.path, shown.root, shown.rules)),
				},
				// VS Code parity: copyRelativeFilePath.
				id: FILE_EXPLORER_ACTION_IDS.copyRelativePath,
				input: noActionInput,
				title: fileExplorerMessages.copyRelativePath,
			}),
		),
		...(localFileHost === null
			? []
			: [
					typedRuntime.register(
						scope,
						defineAction({
							category: VIEW_CATEGORY,
							execution,
							getAvailability: rowAvailability,
							handler: {
								// Each item in row order, as VS Code reveals each resource it acts on.
								execute: (context) => {
									const shown = shownTree();
									if (shown === null) return TREE_CHANGED;
									const items = explorerContext(shown).filter(isNameable);
									if (items.length === 0) return { kind: 'unchanged' };
									context.markCommitted();
									for (const item of items) localFileHost.reveal(item.path);
									return { kind: 'completed' };
								},
							},
							// VS Code parity: revealFileInOS.
							id: FILE_EXPLORER_ACTION_IDS.revealInOS,
							input: noActionInput,
							title: {
								...fileExplorerMessages.revealInOS,
								values: { system: localFileHost.system },
							},
						}),
					),
				]),
	];
}
