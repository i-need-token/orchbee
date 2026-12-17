import { fileExplorerMessages } from '@orchbee/i18n';

import {
	type FilePathRules,
	filePathChild,
	filePathKey,
	filePathName,
	filePathParent,
} from '../../file-session';
import { EXPLORER_UNDO_SOURCE } from '../constants/explorer-undo-source';
import type { ExplorerCopiedFiles, ExplorerMovedFile } from '../types/explorer-file-operations';
import { mutationFailureReason } from '../utils/mutationFailureReason';
import { mutationRequestId } from '../utils/mutationRequestId';
import { distinctParents } from './distinctParents';
import type { ExplorerEdit } from './ExplorerEdit';
import type { ExplorerFileContext } from './ExplorerFileContext';
import type { ExplorerItem } from './explorer-item';
import { validateExplorerName, wellFormedExplorerName } from './explorer-name-validation';
import { explorerFocusedItem } from './explorerFocusedItem';
import { explorerPasteFolders } from './explorerPasteFolders';
import type { ExplorerUndoElements } from './ExplorerUndoElements';
import { filePathParents } from './filePathParents';
import { isNameableItem } from './isNameableItem';
import { type ExplorerDeleteMode, removeFiles } from './removeFiles';
import { type ExplorerFileFailure, transferFiles } from './transferFiles';

type ShownTree = NonNullable<ReturnType<ExplorerFileContext['shown']>>;

interface ExplorerFileCommandsOptions {
	readonly context: ExplorerFileContext;
	readonly edit: ExplorerEdit;
	readonly elements: ExplorerUndoElements;
	/** Gives the keys back to the tree, as VS Code's Explorer does once an edit ends. */
	readonly focusTree: () => void;
	/** Marks the system clipboard as holding what was cut or copied; null when it could not. */
	readonly markClipboard: () => string | null;
}

/** Whether VS Code's delete question names one file, one folder or several items. */
function questionShape(count: number, first: ExplorerItem): 'folder' | 'other' | 'several' {
	if (count > 1) return 'several';
	return first.directory ? 'folder' : 'other';
}

/** Which of VS Code's questions before a delete asks about these items. */
function deleteShape(
	items: readonly ExplorerItem[],
	mode: ExplorerDeleteMode,
): 'files' | 'folder' | 'folders' | 'mixed' | 'other' {
	const folders = items.some((item) => item.directory);
	const files = items.some((item) => !item.directory);
	if (folders && files) return 'mixed';
	if (items.length > 1) return folders ? 'folders' : 'files';
	// VS Code moves a link to a folder to the trash as the file it is.
	const [only] = items;
	return only?.directory === true && (mode === 'permanent' || only.entry?.symlink !== true)
		? 'folder'
		: 'other';
}

/** The path a typed name reaches below a folder, each separator taking it one folder further. */
function typedPath(folder: string, name: string, rules: FilePathRules): string {
	return name
		.split(rules.os === 'windows' ? /[\\/]/u : /\//u)
		.filter((part) => part.length > 0)
		.reduce((parent, part) => filePathChild(parent, part, rules), folder);
}

/**
 * The Explorer's file operations as VS Code's Explorer commands run them on one Workspace's tree: a
 * new file or folder and a rename named in the row's input, deletion to the trash or for good with
 * VS Code's questions, cut, copy and paste through the window's Explorer clipboard, and undo and
 * redo of each through the Workspace's stack. A file operation reaches the overlay's tabs, which
 * follow what moved and close for what was deleted, and the folders it changed list again at once.
 */
export class ExplorerFileCommands {
	readonly #context: ExplorerFileContext;
	readonly #edit: ExplorerEdit;
	readonly #elements: ExplorerUndoElements;
	readonly #focusTree: () => void;
	readonly #markClipboard: () => string | null;

	constructor(options: ExplorerFileCommandsOptions) {
		this.#context = options.context;
		this.#edit = options.edit;
		this.#elements = options.elements;
		this.#focusTree = options.focusTree;
		this.#markClipboard = options.markClipboard;
	}

	/** Whether the session may change files. */
	get editable(): boolean {
		return this.#context.editable;
	}

	/** Whether there are items for VS Code's commands for several. */
	get hasItems(): boolean {
		return this.#context.contextItems().length > 0;
	}

	/** Whether there is an item for VS Code's commands for one. */
	get hasFocusedItem(): boolean {
		return this.#context.focusedItem() !== null;
	}

	/** Whether a paste here has files to take: cut or copied on this machine. */
	get canPaste(): boolean {
		const copied = this.#context.operations.clipboard.get();
		return copied !== null && copied.machine === this.#context.machine;
	}

	get canUndo(): boolean {
		return this.#context.undoes && this.#context.stack.canUndo(EXPLORER_UNDO_SOURCE);
	}

	get canRedo(): boolean {
		return this.#context.undoes && this.#context.stack.canRedo(EXPLORER_UNDO_SOURCE);
	}

	/**
	 * VS Code's New File and New Folder: a row for the name in the focused folder, the focused
	 * file's folder, or the root. A name with separators creates the folders on its way, and one that
	 * ends in a separator is a folder. A new folder takes the selection and a new file opens pinned.
	 */
	async create(directory: boolean): Promise<void> {
		const { signal, tree } = this.#context;
		const shown = this.#context.shown();
		if (shown === null || !this.editable) return;
		this.#edit.cancel();
		const { rules } = shown;
		const focused = explorerFocusedItem(shown.model);
		let folder = shown.root;
		if (focused !== null && isNameableItem(focused)) {
			folder = focused.directory ? focused.path : (filePathParent(focused.path, rules) ?? folder);
		}
		const key = await tree.beginNew(folder, directory);
		if (key === null) return;
		if (signal.aborted) {
			tree.endNew();
			return;
		}
		this.#edit.start({
			directory,
			folder,
			key,
			onFinish: (value, apply, keepsKeys) => {
				tree.endNew();
				if (keepsKeys) this.#focusTree();
				if (apply) void this.#create(folder, value, directory, rules);
			},
			validate: (value) =>
				validateExplorerName(value, {
					current: '',
					taken: (name) => tree.hasChild(folder, name, null),
					windows: rules.os === 'windows',
				}),
			value: '',
		});
	}

	/** VS Code's Rename: the focused item's name in its row, its part before the last dot selected. */
	rename(): void {
		const { tree } = this.#context;
		const shown = this.#context.shown();
		const item = this.#context.focusedItem();
		if (shown === null || item === null || !this.editable) return;
		const { rules } = shown;
		const folder = filePathParent(item.path, rules);
		if (folder === null) return;
		this.#edit.cancel();
		const key = filePathKey(item.path, rules);
		shown.model.reveal(key, { onlyOutOfSight: true });
		this.#edit.start({
			directory: item.directory,
			folder,
			key,
			onFinish: (value, apply, keepsKeys) => {
				if (keepsKeys) this.#focusTree();
				if (apply) void this.#rename(item, folder, value, rules);
			},
			validate: (value) =>
				validateExplorerName(value, {
					current: item.name,
					taken: (name) => tree.hasChild(folder, name, key),
					windows: rules.os === 'windows',
				}),
			value: item.name,
		});
	}

	/**
	 * VS Code's Delete and Delete Permanently on what its commands act on, the root left out: the
	 * questions about unsaved edits and read-only items, then the confirmation, which
	 * `explorer.confirm_delete` turns off for the trash alone, and when the trash fails, whether to
	 * delete for good instead. Every item is read-only to a session that may not change files.
	 */
	async delete(permanent: boolean): Promise<void> {
		const shown = this.#context.shown();
		if (shown === null || this.#edit.key !== null) return;
		const items = distinctParents(this.#context.contextItems(), shown.rules);
		if (items.length === 0) return;
		await this.#delete(items, shown.rules, permanent ? 'permanent' : 'trash', false, false);
	}

	/**
	 * VS Code's Cut and Copy: what its commands act on becomes the window's Explorer clipboard and
	 * the connection's, which a paste reads, and replaces what the system's holds; cut rows dim until
	 * a paste moves them.
	 */
	copy(cut: boolean): void {
		const { machine, operations, workspaceId } = this.#context;
		const shown = this.#context.shown();
		if (shown === null || (cut && !this.editable)) return;
		const paths = this.#context.contextItems().map((item) => item.path);
		if (paths.length === 0) return;
		const mark = this.#markClipboard();
		operations.clipboard.set({ cut, machine, mark, paths, rules: shown.rules, workspaceId });
		this.#context.shareClipboard(paths, cut);
	}

	/** VS Code's Escape on cut rows, which calls the cut off; whether there was one. */
	readonly cancelCut = (): boolean => {
		const copied = this.#context.operations.clipboard.get();
		if (copied === null || !copied.cut || copied.machine !== this.#context.machine) return false;
		this.#clearCut(copied);
		return true;
	};

	/**
	 * VS Code's Paste into the focused folder, the focused file's folder or the root, and an item
	 * pasted on itself into its folder. A cut moves the items and fails on a name taken there; a copy
	 * takes the next free name, "name copy" then "name copy 2". The first item pasted takes the
	 * selection, and a single file opens pinned while the tree keeps the keys.
	 */
	async paste(): Promise<void> {
		const shown = this.#context.shown();
		const copied = this.#context.operations.clipboard.get();
		if (shown === null || copied === null || !this.editable || this.#edit.key !== null) return;
		if (copied.machine !== this.#context.machine) return;
		try {
			await this.#paste(shown, copied);
		} finally {
			if (copied.cut) this.#clearCut(copied);
		}
	}

	/** VS Code's Undo in the Explorer, asking first about a change that asks for it. */
	async undo(): Promise<void> {
		if (!this.#context.undoes) return;
		const { format } = this.#context;
		const outcome = await this.#context.stack.undo(EXPLORER_UNDO_SOURCE, async (label) => {
			const answer = await this.#context.ask(
				{
					detail: '',
					focus: 'primary',
					message: format(fileExplorerMessages.undoQuestion, { label }),
					names: [],
					primary: format(fileExplorerMessages.undoYes),
				},
				format(fileExplorerMessages.undoNo),
			);
			return answer.choice === 'primary';
		});
		if (outcome.kind !== 'failed') return;
		this.#context.report(
			format(fileExplorerMessages.undoFailed, {
				label: outcome.label,
				reason: format(mutationFailureReason(outcome.error)),
			}),
		);
	}

	async redo(): Promise<void> {
		if (!this.#context.undoes) return;
		const { format } = this.#context;
		const outcome = await this.#context.stack.redo(EXPLORER_UNDO_SOURCE);
		if (outcome.kind !== 'failed') return;
		this.#context.report(
			format(fileExplorerMessages.redoFailed, {
				label: outcome.label,
				reason: format(mutationFailureReason(outcome.error)),
			}),
		);
	}

	/** Calls off the edit of a tree that goes. */
	dispose(): void {
		this.#edit.cancel();
	}

	#clearCut(copied: ExplorerCopiedFiles): void {
		const { clipboard } = this.#context.operations;
		if (clipboard.get() !== copied) return;
		clipboard.set(null);
		if (copied.machine === this.#context.machine) this.#context.shareClipboard([], false);
	}

	async #create(
		folder: string,
		value: string,
		directory: boolean,
		rules: FilePathRules,
	): Promise<void> {
		const { format, signal, stack, tree } = this.#context;
		const name = wellFormedExplorerName(value);
		const folderAsked =
			directory || value.endsWith('/') || (rules.os === 'windows' && value.endsWith('\\'));
		const path = typedPath(folder, name, rules);
		const type = folderAsked ? 'directory' : 'file';
		const result = await this.#context.run(
			({ requests, session }) =>
				session.mutations.create({ path, requestId: mutationRequestId(), type }, requests),
			{ label: format(fileExplorerMessages.undoCreate, { name }) },
		);
		if (result.kind === 'error') {
			const retry = await this.#context.reportWithRetry(
				format(fileExplorerMessages.createFailed, {
					name,
					reason: format(mutationFailureReason(result.error)),
				}),
				format(fileExplorerMessages.createRetry),
			);
			if (retry) await this.#create(folder, value, directory, rules);
			return;
		}
		stack.push(this.#elements.created(path, name, type, rules));
		await tree.settle([folder]);
		if (folderAsked) await tree.select(path);
		// A new file is empty, so there is its text to write and nothing to preview.
		else if (!signal.aborted) await this.#context.open(path, rules, true, true);
	}

	async #rename(
		item: ExplorerItem,
		folder: string,
		value: string,
		rules: FilePathRules,
	): Promise<void> {
		const { format, operations, stack, tree, workspaceId } = this.#context;
		const name = wellFormedExplorerName(value);
		const to = typedPath(folder, name, rules);
		// Compared as spelled, so a rename in case alone goes ahead on a machine that ignores case.
		if (to === item.path) return;
		const label = format(fileExplorerMessages.undoRename, { from: item.name, to: name });
		const result = await this.#context.run(
			({ requests, session }) =>
				session.mutations.rename({ from: item.path, requestId: mutationRequestId(), to }, requests),
			{ label },
		);
		if (result.kind === 'error') {
			this.#context.report(
				format(fileExplorerMessages.renameFailed, {
					name: item.name,
					reason: format(mutationFailureReason(result.error)),
				}),
			);
			return;
		}
		const moves = [{ from: item.path, to }];
		operations.tabs.moved(workspaceId, this.#context.machine, moves, rules);
		stack.push(this.#elements.moved(moves, label, rules));
		await tree.settleRename(item.path, to);
	}

	async #paste(shown: ShownTree, copied: ExplorerCopiedFiles): Promise<void> {
		const { rules } = shown;
		const { format, operations, stack, tree, workspaceId } = this.#context;
		const into = explorerPasteFolders(shown, copied.paths);
		if (into === null) {
			this.#context.report(format(fileExplorerMessages.pasteAncestor));
			return;
		}
		const targets = new Map<string, string[]>();
		for (const [index, source] of copied.paths.entries()) {
			const target = into[index] ?? shown.root;
			const sources = targets.get(target);
			if (sources === undefined) targets.set(target, [source]);
			else sources.push(source);
		}
		const pasted: ExplorerMovedFile[] = [];
		let failure: ExplorerFileFailure | null = null;
		await this.#context.run(
			async ({ cancelled, requests, session }) => {
				for (const [targetDirectory, sources] of targets) {
					const transferred = await transferFiles(session.mutations, {
						cancelled,
						conflict: copied.cut ? 'fail' : 'increment',
						kind: copied.cut ? 'move' : 'copy',
						rules,
						signal: requests,
						sources,
						targetDirectory,
					});
					pasted.push(...transferred.done);
					failure ??= transferred.failure;
				}
			},
			{
				cancellable:
					copied.paths.length > 1
						? format(
								copied.cut
									? fileExplorerMessages.progressMoving
									: fileExplorerMessages.progressCopying,
								{ count: copied.paths.length, shape: 'files' },
							)
						: undefined,
				label: format(copied.cut ? fileExplorerMessages.undoMove : fileExplorerMessages.undoPaste, {
					count: copied.paths.length,
					name: filePathName(copied.paths[0] ?? '', copied.rules),
				}),
			},
		);
		this.#reportPaste(failure, rules);
		const [first] = pasted;
		if (first === undefined) return;
		const label = {
			count: pasted.length,
			name: filePathName(first.to, rules),
		};
		const folders = [...targets.keys()];
		if (copied.cut) {
			operations.tabs.moved(workspaceId, this.#context.machine, pasted, rules);
			stack.push(this.#elements.moved(pasted, format(fileExplorerMessages.undoMove, label), rules));
			folders.push(
				...filePathParents(
					pasted.map(({ from }) => from),
					rules,
				),
			);
		} else {
			stack.push(
				this.#elements.copied(pasted, format(fileExplorerMessages.undoPaste, label), rules),
			);
		}
		await tree.settle(folders);
		await this.#context.showPasted(first.to, pasted.length === 1, rules);
	}

	#reportPaste(failure: ExplorerFileFailure | null, rules: FilePathRules): void {
		if (failure === null) return;
		const { format } = this.#context;
		this.#context.report(
			format(fileExplorerMessages.pasteFailed, {
				name: filePathName(failure.path ?? '', rules),
				reason: format(mutationFailureReason(failure.error)),
			}),
		);
	}

	async #delete(
		items: readonly ExplorerItem[],
		rules: FilePathRules,
		mode: ExplorerDeleteMode,
		skipConfirm: boolean,
		ignoreMissing: boolean,
	): Promise<void> {
		const { format, operations, stack, workspaceId } = this.#context;
		const [first] = items;
		if (first === undefined) return;
		const { os } = rules;
		const count = items.length;
		const paths = items.map((item) => item.path);
		const primary =
			mode === 'trash'
				? format(fileExplorerMessages.deleteMoveToTrash, { os })
				: format(fileExplorerMessages.deleteConfirm);
		let confirmed = skipConfirm;
		const unsaved = operations.tabs.unsaved(workspaceId, this.#context.machine, paths, rules);
		if (unsaved.length > 0) {
			// Yes drops the unsaved edits, so Cancel takes the keys.
			const answer = await this.#context.ask({
				detail: format(fileExplorerMessages.deleteUnsavedDetail),
				focus: 'cancel',
				message: format(fileExplorerMessages.deleteUnsaved, {
					count: unsaved.length,
					name: first.name,
					shape: questionShape(count, first),
				}),
				names: [],
				primary,
			});
			if (answer.choice !== 'primary') return;
			confirmed = true;
		}
		const readOnly = confirmed
			? []
			: items.filter((item) => !this.editable || item.entry?.readonly === true);
		const [firstReadOnly] = readOnly;
		if (firstReadOnly !== undefined) {
			const answer = await this.#context.ask({
				detail: format(fileExplorerMessages.deleteReadOnlyDetail),
				focus: 'primary',
				message: format(fileExplorerMessages.deleteReadOnly, {
					name: first.name,
					shape: questionShape(readOnly.length, firstReadOnly),
				}),
				names: [],
				primary: format(fileExplorerMessages.deleteContinue),
			});
			if (answer.choice !== 'primary') return;
		}
		// VS Code restores no folder's contents on undo.
		const deleteDetail = items.some((item) => item.directory)
			? format(fileExplorerMessages.questionIrreversible)
			: format(fileExplorerMessages.deleteRestoreWithUndo, { count });
		if (!confirmed) {
			const values = { count, name: first.name, shape: deleteShape(items, mode) };
			const names = this.#context.names(items);
			const goesAhead =
				mode === 'trash'
					? await this.#context.confirm('explorer.confirm_delete', {
							detail: format(fileExplorerMessages.deleteRestoreFromTrash, { count, os }),
							focus: 'primary',
							message: format(fileExplorerMessages.deleteQuestion, values),
							names,
							primary,
						})
					: (
							await this.#context.ask({
								detail: deleteDetail,
								focus: 'cancel',
								message: format(fileExplorerMessages.deletePermanentlyQuestion, values),
								names,
								primary,
							})
						).choice === 'primary';
			if (!goesAhead) return;
		}
		const deletion = { ignoreMissing, mode, paths };
		const removal = await this.#context.run(
			({ requests, session }) => removeFiles(session.mutations, deletion, requests),
			{
				label: format(fileExplorerMessages.undoDelete, { count: paths.length, name: first.name }),
			},
		);
		if (removal.deleted.length > 0) {
			operations.tabs.deleted(workspaceId, this.#context.machine, removal.deleted, rules);
		}
		this.#context.settleLater(filePathParents(paths, rules));
		if (removal.failure === null) {
			if (removal.stashes.length > 0) {
				stack.push(this.#elements.deleted(deletion, removal.stashes, first.name, rules));
			}
			return;
		}
		const retry =
			mode === 'trash'
				? await this.#context.ask({
						detail: deleteDetail,
						focus: 'cancel',
						message: format(fileExplorerMessages.deleteTrashFailed, { os }),
						names: [],
						primary: format(fileExplorerMessages.deleteTrashFailedConfirm),
					})
				: await this.#context.ask({
						detail: '',
						focus: 'primary',
						message: format(fileExplorerMessages.deleteFailed, {
							name: filePathName(removal.failure.path ?? first.path, rules),
							reason: format(mutationFailureReason(removal.failure.error)),
						}),
						names: [],
						primary: format(fileExplorerMessages.deleteRetry),
					});
		if (retry.choice === 'primary') await this.#delete(items, rules, 'permanent', true, true);
	}
}
