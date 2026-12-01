import {
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionAvailabilityContext,
	type ActionDisposable,
	type ActionMessageDescriptor,
	type ActionResult,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { fileExplorerMessages, fileOverlayMessages, workbenchMessages } from '@orchbee/i18n';

import {
	FILE_EXPLORER_ACTION_IDS,
	type FileExplorerActionCatalog,
} from '../../file-explorer-actions';
import type { ExplorerFileCommands } from '../model/ExplorerFileCommands';
import type { ExplorerFileDownloads } from '../model/ExplorerFileDownloads';

/** The Explorer's file operations. */
type ExplorerFileActionId = (typeof FILE_EXPLORER_ACTION_IDS)[
	| 'copy'
	| 'cut'
	| 'deletePermanently'
	| 'download'
	| 'newFile'
	| 'newFolder'
	| 'paste'
	| 'redo'
	| 'rename'
	| 'trash'
	| 'undo'];

/** Where Action search lists an Action. */
interface ActionCategory {
	readonly id: string;
	readonly title: ActionMessageDescriptor;
}

const FILE_CATEGORY: ActionCategory = { id: 'file', title: fileOverlayMessages.categoryFile };
const VIEW_CATEGORY: ActionCategory = { id: 'view', title: workbenchMessages.actionCategoryView };
const ENABLED: ActionAvailability = { kind: 'enabled' };
const DISABLED: ActionAvailability = { kind: 'disabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };
const COMPLETED: ActionResult<void> = { kind: 'completed' };
const TREE_CHANGED: ActionResult<void> = { code: 'explorer-tree-changed', kind: 'blocked' };

interface ExplorerFileActionsOptions {
	/** The file operations of the tree the Actions act on; null while there is none. */
	readonly commands: ExplorerFileCommands | null;
	/** The tree's downloads; null where there are none, which hides the command. */
	readonly downloads: ExplorerFileDownloads | null;
	/** The Explorer's own scope. */
	readonly scope: ActionScope;
	/** The adapter the Actions register through, which alone runs them. */
	readonly typedRuntime: TypedActionRuntime<FileExplorerActionCatalog>;
}

function enabledWhen(condition: boolean): ActionAvailability {
	return condition ? ENABLED : DISABLED;
}

/**
 * The Explorer's file operations as Actions: New File and New Folder, and the rows' Rename, Delete,
 * Delete Permanently, Cut, Copy, Paste and Download with the Explorer's Undo and Redo. Action search
 * offers the Workbench's own New File and New Folder instead of these. Each is offered where VS
 * Code's Explorer offers its command and greyed where VS Code's precondition fails; a session that may
 * not change files greys the ones that change them but the deletions, which ask about read-only items
 * and then fail, hides Cut, as VS Code hides it for a read-only folder, and hides Download, which the
 * backend refuses such a session.
 */
export function registerExplorerFileActions({
	commands,
	downloads,
	scope,
	typedRuntime,
}: ExplorerFileActionsOptions): readonly ActionDisposable[] {
	const execution = {
		concurrency: 'parallel',
		concurrencyKey: () => 'file-explorer',
		mode: 'foreground',
	} as const;
	/**
	 * A command Action search leaves out: VS Code's palette leaves out the rows' commands, and the
	 * Workbench offers New File and New Folder there itself.
	 */
	const onRows = (
		context: ActionAvailabilityContext,
		availability: (shown: ExplorerFileCommands) => ActionAvailability,
	): ActionAvailability =>
		commands === null || context.source === 'command-surface' ? HIDDEN : availability(commands);
	const run =
		(step: (shown: ExplorerFileCommands) => Promise<void> | void) =>
		async (context: { readonly markCommitted: () => void }): Promise<ActionResult<void>> => {
			if (commands === null) return TREE_CHANGED;
			context.markCommitted();
			await step(commands);
			return COMPLETED;
		};
	const register = (
		id: ExplorerFileActionId,
		title: (typeof fileExplorerMessages)[keyof typeof fileExplorerMessages],
		getAvailability: (context: ActionAvailabilityContext) => ActionAvailability,
		step: (shown: ExplorerFileCommands) => Promise<void> | void,
		category: ActionCategory = VIEW_CATEGORY,
	): ActionDisposable =>
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution,
				getAvailability,
				handler: { execute: run(step) },
				id,
				input: noActionInput,
				title,
			}),
		);
	// An edit of a new item's name stays open while the person types, so the Action completes once
	// the edit starts, as VS Code's command returns once the input shows.
	const startNew = (directory: boolean) => (shown: ExplorerFileCommands) => {
		void shown.create(directory);
	};
	return [
		// VS Code parity: explorer.newFile.
		register(
			FILE_EXPLORER_ACTION_IDS.newFile,
			fileExplorerMessages.newFile,
			(context) => onRows(context, (shown) => enabledWhen(shown.editable)),
			startNew(false),
			FILE_CATEGORY,
		),
		// VS Code parity: explorer.newFolder.
		register(
			FILE_EXPLORER_ACTION_IDS.newFolder,
			fileExplorerMessages.newFolder,
			(context) => onRows(context, (shown) => enabledWhen(shown.editable)),
			startNew(true),
			FILE_CATEGORY,
		),
		// VS Code parity: renameFile. Without an item to rename, the keys go on to the tree, where
		// Enter opens on a Mac.
		register(
			FILE_EXPLORER_ACTION_IDS.rename,
			fileExplorerMessages.rename,
			(context) => onRows(context, (shown) => enabledWhen(shown.editable && shown.hasFocusedItem)),
			(shown) => shown.rename(),
		),
		// VS Code parity: moveFileToTrash.
		register(
			FILE_EXPLORER_ACTION_IDS.trash,
			fileExplorerMessages.delete,
			(context) => onRows(context, (shown) => enabledWhen(shown.hasItems)),
			(shown) => shown.delete(false),
		),
		// VS Code parity: deleteFile.
		register(
			FILE_EXPLORER_ACTION_IDS.deletePermanently,
			fileExplorerMessages.deletePermanently,
			(context) => onRows(context, (shown) => enabledWhen(shown.hasItems)),
			(shown) => shown.delete(true),
		),
		// VS Code parity: filesExplorer.cut.
		register(
			FILE_EXPLORER_ACTION_IDS.cut,
			fileExplorerMessages.cut,
			(context) =>
				onRows(context, (shown) => (shown.editable ? enabledWhen(shown.hasItems) : HIDDEN)),
			(shown) => shown.copy(true),
		),
		// VS Code parity: filesExplorer.copy.
		register(
			FILE_EXPLORER_ACTION_IDS.copy,
			fileExplorerMessages.copy,
			(context) => onRows(context, (shown) => enabledWhen(shown.hasItems)),
			(shown) => shown.copy(false),
		),
		// VS Code parity: filesExplorer.paste.
		register(
			FILE_EXPLORER_ACTION_IDS.paste,
			fileExplorerMessages.paste,
			(context) => onRows(context, (shown) => enabledWhen(shown.editable && shown.canPaste)),
			(shown) => shown.paste(),
		),
		// VS Code parity: explorer.download.
		register(
			FILE_EXPLORER_ACTION_IDS.download,
			fileExplorerMessages.download,
			(context) =>
				onRows(context, (shown) => (downloads !== null && shown.editable ? ENABLED : HIDDEN)),
			() => downloads?.download(),
		),
		// VS Code parity: the Explorer's implementation of undo and redo.
		register(
			FILE_EXPLORER_ACTION_IDS.undo,
			fileExplorerMessages.undo,
			(context) => onRows(context, (shown) => enabledWhen(shown.canUndo)),
			(shown) => shown.undo(),
		),
		register(
			FILE_EXPLORER_ACTION_IDS.redo,
			fileExplorerMessages.redo,
			(context) => onRows(context, (shown) => enabledWhen(shown.canRedo)),
			(shown) => shown.redo(),
		),
	];
}
