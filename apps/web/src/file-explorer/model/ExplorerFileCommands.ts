import type { ActionScope } from '@orchbee/actions';
import { fileExplorerMessages, type MessageDescriptor } from '@orchbee/i18n';

import type { FileOverlayOpenFile } from '../../file-overlay';
import {
	type FileDeleted,
	type FileError,
	type FileMutationPort,
	type FilePathRules,
	type FileResult,
	type FileTransferItem,
	type FileUndoElement,
	type FileUndoStack,
	type FileWorkspaceSession,
	filePathChild,
	filePathKey,
	filePathName,
	filePathParent,
	isFilePathWithin,
} from '../../file-session';
import { readSetting, type UserSettingsControl } from '../../user-settings';
import type {
	ExplorerCopiedFiles,
	ExplorerFileOperations,
	ExplorerMovedFile,
} from '../types/explorer-file-operations';
import type { FileExplorerNotifications } from '../types/file-explorer-notifications';
import { mutationFailureReason } from '../utils/mutationFailureReason';
import { mutationRequestId } from '../utils/mutationRequestId';
import type { ExplorerEdit } from './ExplorerEdit';
import type { ExplorerItem } from './explorer-item';
import { validateExplorerName, wellFormedExplorerName } from './explorer-name-validation';
import { explorerContext } from './explorerContext';
import { explorerFocusedItem } from './explorerFocusedItem';
import type {
	ExplorerQuestion,
	ExplorerQuestionName,
	ExplorerQuestions,
} from './ExplorerQuestions';
import type { ExplorerTree, ExplorerTreeState } from './ExplorerTree';

type FormatMessage = (
	descriptor: MessageDescriptor,
	values?: Readonly<Record<string, number | string>>,
) => string;

type ShownTree = Extract<ExplorerTreeState, { readonly kind: 'tree' }>;

type DeleteMode = 'permanent' | 'trash';

/** The first failure of a request, and the item it named when it was one item's. */
interface Failure {
	readonly error: FileError;
	readonly path: string | null;
}

/** What a deletion came to across its requests. */
interface Removal {
	/** The items it deleted. */
	readonly deleted: readonly string[];
	readonly failure: Failure | null;
	/** What an undo restores, one per request that kept anything. */
	readonly stashes: readonly string[];
}

interface ExplorerFileCommandsOptions {
	readonly edit: ExplorerEdit;
	/** Gives the keys back to the tree, as VS Code's Explorer does once an edit ends. */
	readonly focusTree: () => void;
	readonly formatMessage: FormatMessage;
	readonly notifications: FileExplorerNotifications;
	/** Opens a file in the file overlay, where a new or pasted file opens. */
	readonly openFile: FileOverlayOpenFile;
	readonly operations: ExplorerFileOperations;
	readonly questions: ExplorerQuestions;
	/** The Explorer's own scope, which opening a file runs in. */
	readonly scope: ActionScope;
	readonly session: FileWorkspaceSession;
	/** Where Do not ask me again writes `explorer.confirm_delete`; without them it is not written. */
	readonly settings: UserSettingsControl | undefined;
	readonly tree: ExplorerTree;
}

/** The undo source of the Explorer's operations, VS Code's Explorer undo implementation. */
const UNDO_SOURCE = 'explorer';
/** How many items one request names at most. */
const REQUEST_ITEMS = 256;
/** How many names a question lists, as VS Code's dialogs name at most. */
const NAMED_FILES = 10;
const UNAVAILABLE: FileError = { code: 'unavailable' };

function chunks<T>(items: readonly T[], size: number): readonly (readonly T[])[] {
	const result: T[][] = [];
	for (let start = 0; start < items.length; start += size) {
		result.push(items.slice(start, start + size));
	}
	return result;
}

/** The items none of the others holds, as VS Code's `distinctParents`. */
function distinctParents(
	items: readonly ExplorerItem[],
	rules: FilePathRules,
): readonly ExplorerItem[] {
	return items.filter(
		(item) =>
			!items.some(
				(other) =>
					other !== item &&
					filePathKey(other.path, rules) !== filePathKey(item.path, rules) &&
					isFilePathWithin(item.path, other.path, rules),
			),
	);
}

/**
 * Whether a request can name an item: not the root, nor the row for a new item's name, which has
 * none, and with a name the machine can spell.
 */
function isNameable(item: ExplorerItem): boolean {
	return item.entry !== null && !item.entry.unrepresentable && item.name.length > 0;
}

/** The first failure of a request, of the whole or of one item. */
function firstFailure(
	result: FileResult<readonly { readonly error: FileError | null; readonly path: string }[]>,
): Failure | null {
	if (result.kind === 'error') return { error: result.error, path: null };
	const failed = result.value.find((item) => item.error !== null);
	if (failed === undefined || failed.error === null) return null;
	return { error: failed.error, path: failed.path };
}

/** Whether VS Code's delete question names one file, one folder or several items. */
function questionShape(count: number, first: ExplorerItem): 'folder' | 'other' | 'several' {
	if (count > 1) return 'several';
	return first.directory ? 'folder' : 'other';
}

/** Which of VS Code's questions before a delete asks about these items. */
function deleteShape(
	items: readonly ExplorerItem[],
	mode: DeleteMode,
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

function parentsOf(paths: readonly string[], rules: FilePathRules): readonly string[] {
	return paths.flatMap((path) => filePathParent(path, rules) ?? []);
}

/**
 * The Explorer's file operations as VS Code's Explorer commands run them on one Workspace's tree: a
 * new file or folder and a rename named in the row's input, deletion to the trash or for good with
 * VS Code's questions, cut, copy and paste through the window's Explorer clipboard, and undo and
 * redo of each through the Workspace's stack. A file operation reaches the overlay's tabs, which
 * follow what moved and close for what was deleted, and the folders it changed list again at once.
 * An undo or a redo runs in the Workspace's session of its time, which may be a later one than the
 * change's.
 */
export class ExplorerFileCommands {
	readonly #aborted = new AbortController();
	readonly #edit: ExplorerEdit;
	readonly #focusTree: () => void;
	readonly #format: FormatMessage;
	readonly #notifications: FileExplorerNotifications;
	readonly #openFile: FileOverlayOpenFile;
	readonly #operations: ExplorerFileOperations;
	readonly #questions: ExplorerQuestions;
	readonly #scope: ActionScope;
	readonly #session: FileWorkspaceSession;
	readonly #settings: UserSettingsControl | undefined;
	readonly #tree: ExplorerTree;
	readonly #workspaceId: string;

	constructor(options: ExplorerFileCommandsOptions) {
		this.#edit = options.edit;
		this.#focusTree = options.focusTree;
		this.#format = options.formatMessage;
		this.#notifications = options.notifications;
		this.#openFile = options.openFile;
		this.#operations = options.operations;
		this.#questions = options.questions;
		this.#scope = options.scope;
		this.#session = options.session;
		this.#settings = options.settings;
		this.#tree = options.tree;
		this.#workspaceId = options.session.workspaceId;
	}

	/** Whether the session may change files. */
	get editable(): boolean {
		return this.#session.capabilities.has('files-edit');
	}

	/** Whether a paste here has files to take: cut or copied on this machine. */
	get canPaste(): boolean {
		const copied = this.#operations.clipboard.get();
		return copied !== null && copied.machine === this.#session.machine;
	}

	get canUndo(): boolean {
		return this.#stack().canUndo(UNDO_SOURCE);
	}

	get canRedo(): boolean {
		return this.#stack().canRedo(UNDO_SOURCE);
	}

	/** The items VS Code's commands for several items act on, the root and new rows left out. */
	contextItems(): readonly ExplorerItem[] {
		const shown = this.#shown();
		return shown === null ? [] : explorerContext(shown).filter(isNameable);
	}

	/** The item VS Code's commands for one item act on, while it can be named. */
	focusedItem(): ExplorerItem | null {
		const shown = this.#shown();
		const item = shown === null ? null : explorerFocusedItem(shown.model);
		return item !== null && isNameable(item) ? item : null;
	}

	/**
	 * VS Code's New File and New Folder: a row for the name in the focused folder, the focused
	 * file's folder, or the root. A name with separators creates the folders on its way, and one that
	 * ends in a separator is a folder. A new folder takes the selection and a new file opens pinned.
	 */
	async create(directory: boolean): Promise<void> {
		const shown = this.#shown();
		if (shown === null || !this.editable) return;
		this.#edit.cancel();
		const { rules } = shown;
		const focused = explorerFocusedItem(shown.model);
		let folder = shown.root;
		if (focused !== null && isNameable(focused)) {
			folder = focused.directory ? focused.path : (filePathParent(focused.path, rules) ?? folder);
		}
		const key = await this.#tree.beginNew(folder, directory);
		if (key === null) return;
		if (this.#aborted.signal.aborted) {
			this.#tree.endNew();
			return;
		}
		this.#edit.start({
			directory,
			folder,
			key,
			onFinish: (value, apply, keepsKeys) => {
				this.#tree.endNew();
				if (keepsKeys) this.#focusTree();
				if (apply) void this.#create(folder, value, directory, rules);
			},
			validate: (value) =>
				validateExplorerName(value, {
					current: '',
					taken: (name) => this.#tree.hasChild(folder, name, null),
					windows: rules.os === 'windows',
				}),
			value: '',
		});
	}

	/** VS Code's Rename: the focused item's name in its row, its part before the last dot selected. */
	rename(): void {
		const shown = this.#shown();
		const item = this.focusedItem();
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
					taken: (name) => this.#tree.hasChild(folder, name, key),
					windows: rules.os === 'windows',
				}),
			value: item.name,
		});
	}

	/**
	 * VS Code's Delete and Delete Permanently on what its commands act on, the root left out: the
	 * questions about unsaved edits and read-only items, then the confirmation, which
	 * `explorer.confirm_delete` turns off for the trash alone, and when the trash fails, whether to
	 * delete for good instead.
	 */
	async delete(permanent: boolean): Promise<void> {
		const shown = this.#shown();
		if (shown === null || !this.editable || this.#edit.key !== null) return;
		const items = distinctParents(this.contextItems(), shown.rules);
		if (items.length === 0) return;
		await this.#delete(items, shown.rules, permanent ? 'permanent' : 'trash', false, false);
	}

	/**
	 * VS Code's Cut and Copy: what its commands act on becomes the window's Explorer clipboard and
	 * the connection's, which a paste reads; cut rows dim until a paste moves them.
	 */
	copy(cut: boolean): void {
		const shown = this.#shown();
		if (shown === null || (cut && !this.editable)) return;
		const paths = this.contextItems().map((item) => item.path);
		if (paths.length === 0) return;
		const { machine, mutations } = this.#session;
		this.#operations.clipboard.set({
			cut,
			machine,
			paths,
			rules: shown.rules,
			workspaceId: this.#workspaceId,
		});
		void mutations.clipboard(paths, cut);
	}

	/** VS Code's Escape on cut rows, which calls the cut off; whether there was one. */
	readonly cancelCut = (): boolean => {
		const copied = this.#operations.clipboard.get();
		if (copied === null || !copied.cut || copied.machine !== this.#session.machine) return false;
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
		const shown = this.#shown();
		const copied = this.#operations.clipboard.get();
		if (shown === null || copied === null || !this.editable || this.#edit.key !== null) return;
		if (copied.machine !== this.#session.machine) return;
		try {
			await this.#paste(shown, copied);
		} finally {
			if (copied.cut) this.#clearCut(copied);
		}
	}

	/** VS Code's Undo in the Explorer, asking first about a change that asks for it. */
	async undo(): Promise<void> {
		const outcome = await this.#stack().undo(UNDO_SOURCE, (label) => this.#confirmUndo(label));
		if (outcome.kind !== 'failed' || this.#aborted.signal.aborted) return;
		this.#report(
			this.#format(fileExplorerMessages.undoFailed, {
				label: outcome.label,
				reason: this.#format(mutationFailureReason(outcome.error)),
			}),
		);
	}

	async redo(): Promise<void> {
		const outcome = await this.#stack().redo(UNDO_SOURCE);
		if (outcome.kind !== 'failed' || this.#aborted.signal.aborted) return;
		this.#report(
			this.#format(fileExplorerMessages.redoFailed, {
				label: outcome.label,
				reason: this.#format(mutationFailureReason(outcome.error)),
			}),
		);
	}

	/** Calls off the questions and requests of a tree that goes; its changes stay to undo. */
	dispose(): void {
		this.#aborted.abort();
		this.#edit.cancel();
	}

	#shown(): ShownTree | null {
		const { state } = this.#tree;
		return state.kind === 'tree' ? state : null;
	}

	#stack(): FileUndoStack {
		return this.#operations.undo(this.#workspaceId);
	}

	#settleLater(folders: readonly string[]): void {
		void this.#tree.settle(folders);
	}

	#open(path: string, rules: FilePathRules, focus: boolean): Promise<unknown> {
		return this.#openFile(
			{
				focus,
				preview: false,
				resource: { key: filePathKey(path, rules), path },
				workspaceId: this.#workspaceId,
			},
			{ scope: this.#scope, source: 'programmatic' },
		).completion;
	}

	#report(message: string): void {
		void this.#notifications.notify({ message, severity: 'error', signal: this.#aborted.signal });
	}

	#clearCut(copied: ExplorerCopiedFiles): void {
		const { clipboard } = this.#operations;
		if (clipboard.get() !== copied) return;
		clipboard.set(null);
		if (copied.machine === this.#session.machine) void this.#session.mutations.clipboard([], false);
	}

	#ask(question: Omit<ExplorerQuestion, 'cancel'>): ReturnType<ExplorerQuestions['ask']> {
		return this.#questions.ask(
			{ ...question, cancel: this.#format(fileExplorerMessages.questionCancel) },
			this.#aborted.signal,
		);
	}

	async #confirmUndo(label: string): Promise<boolean> {
		const answer = await this.#questions.ask(
			{
				cancel: this.#format(fileExplorerMessages.undoNo),
				detail: '',
				focus: 'primary',
				message: this.#format(fileExplorerMessages.undoQuestion, { label }),
				names: [],
				primary: this.#format(fileExplorerMessages.undoYes),
			},
			this.#aborted.signal,
		);
		return answer.confirmed;
	}

	/** Runs an undo's or a redo's requests in the Workspace's session of the time. */
	async #held(
		run: (mutations: FileMutationPort) => Promise<FileError | null>,
	): Promise<FileError | null> {
		const hold = this.#operations.hold(this.#workspaceId);
		if (hold === null) return UNAVAILABLE;
		try {
			return await run(hold.session.mutations);
		} finally {
			hold.release();
		}
	}

	async #create(
		folder: string,
		value: string,
		directory: boolean,
		rules: FilePathRules,
	): Promise<void> {
		const signal = this.#aborted.signal;
		const name = wellFormedExplorerName(value);
		const folderAsked =
			directory || value.endsWith('/') || (rules.os === 'windows' && value.endsWith('\\'));
		const path = typedPath(folder, name, rules);
		const type = folderAsked ? 'directory' : 'file';
		const result = await this.#session.mutations.create(
			{ path, requestId: mutationRequestId(), type },
			signal,
		);
		if (signal.aborted) return;
		if (result.kind === 'error') {
			const answer = await this.#notifications.notify({
				buttons: [this.#format(fileExplorerMessages.createRetry)],
				message: this.#format(fileExplorerMessages.createFailed, {
					name,
					reason: this.#format(mutationFailureReason(result.error)),
				}),
				severity: 'error',
				signal,
			});
			if (answer.kind === 'chosen') await this.#create(folder, value, directory, rules);
			return;
		}
		this.#stack().push(this.#createElement(path, name, type, rules));
		await this.#tree.settle([folder]);
		if (folderAsked) await this.#tree.select(path);
		else await this.#open(path, rules, true);
	}

	async #rename(
		item: ExplorerItem,
		folder: string,
		value: string,
		rules: FilePathRules,
	): Promise<void> {
		const name = wellFormedExplorerName(value);
		const to = typedPath(folder, name, rules);
		// Compared as spelled, so a rename in case alone goes ahead on a machine that ignores case.
		if (to === item.path) return;
		const signal = this.#aborted.signal;
		const result = await this.#session.mutations.rename(
			{ from: item.path, requestId: mutationRequestId(), to },
			signal,
		);
		if (signal.aborted) return;
		if (result.kind === 'error') {
			this.#report(
				this.#format(fileExplorerMessages.renameFailed, {
					name: item.name,
					reason: this.#format(mutationFailureReason(result.error)),
				}),
			);
			return;
		}
		const moves = [{ from: item.path, to }];
		this.#operations.tabs.moved(this.#workspaceId, moves, rules);
		this.#stack().push(
			this.#renameElement(
				moves,
				this.#format(fileExplorerMessages.undoRename, { from: item.name, to: name }),
				rules,
			),
		);
		await this.#tree.settleRename(item.path, to);
	}

	async #paste(shown: ShownTree, copied: ExplorerCopiedFiles): Promise<void> {
		const { rules } = shown;
		const signal = this.#aborted.signal;
		const focused = explorerFocusedItem(shown.model);
		const element = focused !== null && isNameable(focused) ? focused : null;
		const elementPath = element?.path ?? shown.root;
		const elementKey = filePathKey(elementPath, rules);
		const ancestor = copied.paths.some(
			(source) =>
				filePathKey(source, rules) !== elementKey && isFilePathWithin(elementPath, source, rules),
		);
		if (ancestor) {
			this.#report(this.#format(fileExplorerMessages.pasteAncestor));
			return;
		}
		const into =
			element === null || element.directory
				? elementPath
				: (filePathParent(elementPath, rules) ?? shown.root);
		const onItself = filePathParent(elementPath, rules) ?? shown.root;
		const targets = new Map<string, string[]>();
		for (const source of copied.paths) {
			const target = filePathKey(source, rules) === elementKey ? onItself : into;
			const sources = targets.get(target);
			if (sources === undefined) targets.set(target, [source]);
			else sources.push(source);
		}
		const items: FileTransferItem[] = [];
		let failure: { readonly error: FileError; readonly source: string } | null = null;
		for (const [targetDirectory, sources] of targets) {
			for (const chunk of chunks(sources, REQUEST_ITEMS)) {
				const result = await this.#session.mutations.transfer(
					{
						conflict: copied.cut ? 'fail' : 'increment',
						kind: copied.cut ? 'move' : 'copy',
						requestId: mutationRequestId(),
						sources: chunk,
						targetDirectory,
					},
					signal,
				);
				if (signal.aborted) return;
				if (result.kind === 'error') failure ??= { error: result.error, source: chunk[0] ?? '' };
				else items.push(...result.value);
			}
		}
		const failed = items.find((item) => item.error !== null);
		if (failure === null && failed !== undefined && failed.error !== null) {
			failure = { error: failed.error, source: failed.source };
		}
		if (failure !== null) {
			this.#report(
				this.#format(fileExplorerMessages.pasteFailed, {
					name: filePathName(failure.source, rules),
					reason: this.#format(mutationFailureReason(failure.error)),
				}),
			);
		}
		const pasted = items.flatMap((item) =>
			item.error === null &&
			item.path !== null &&
			filePathKey(item.path, rules) !== filePathKey(item.source, rules)
				? [{ from: item.source, to: item.path }]
				: [],
		);
		const [first] = pasted;
		if (first === undefined) return;
		const folders = [...targets.keys()];
		if (copied.cut) {
			this.#operations.tabs.moved(this.#workspaceId, pasted, rules);
			this.#stack().push(this.#moveElement(pasted, rules));
			folders.push(
				...parentsOf(
					pasted.map(({ from }) => from),
					rules,
				),
			);
		} else {
			this.#stack().push(this.#copyElement(pasted, rules));
		}
		await this.#tree.settle(folders);
		await this.#tree.select(first.to);
		if (pasted.length !== 1) return;
		const selected = this.#shown();
		const file = selected === null ? null : explorerFocusedItem(selected.model);
		if (
			file !== null &&
			!file.directory &&
			filePathKey(file.path, rules) === filePathKey(first.to, rules)
		) {
			void this.#open(first.to, rules, false);
		}
	}

	async #delete(
		items: readonly ExplorerItem[],
		rules: FilePathRules,
		mode: DeleteMode,
		skipConfirm: boolean,
		ignoreMissing: boolean,
	): Promise<void> {
		const [first] = items;
		if (first === undefined) return;
		const { os } = rules;
		const count = items.length;
		const paths = items.map((item) => item.path);
		const primary =
			mode === 'trash'
				? this.#format(fileExplorerMessages.deleteMoveToTrash, { os })
				: this.#format(fileExplorerMessages.deleteConfirm);
		let confirmed = skipConfirm;
		const unsaved = this.#operations.tabs.unsaved(this.#workspaceId, paths, rules);
		if (unsaved.length > 0) {
			// Yes drops the unsaved edits, so Cancel takes the keys.
			const answer = await this.#ask({
				detail: this.#format(fileExplorerMessages.deleteUnsavedDetail),
				focus: 'cancel',
				message: this.#format(fileExplorerMessages.deleteUnsaved, {
					count: unsaved.length,
					name: first.name,
					shape: questionShape(count, first),
				}),
				names: [],
				primary,
			});
			if (!answer.confirmed) return;
			confirmed = true;
		}
		const readOnly = confirmed ? [] : items.filter((item) => item.entry?.readonly === true);
		const [firstReadOnly] = readOnly;
		if (firstReadOnly !== undefined) {
			const answer = await this.#ask({
				detail: this.#format(fileExplorerMessages.deleteReadOnlyDetail),
				focus: 'primary',
				message: this.#format(fileExplorerMessages.deleteReadOnly, {
					name: first.name,
					shape: questionShape(readOnly.length, firstReadOnly),
				}),
				names: [],
				primary: this.#format(fileExplorerMessages.deleteContinue),
			});
			if (!answer.confirmed) return;
		}
		// VS Code restores no folder's contents on undo.
		const deleteDetail = items.some((item) => item.directory)
			? this.#format(fileExplorerMessages.deleteIrreversible)
			: this.#format(fileExplorerMessages.deleteRestoreWithUndo, { count });
		const asks =
			!confirmed &&
			(mode === 'permanent' ||
				readSetting(this.#settings?.getSnapshot().snapshot ?? null, 'explorer.confirm_delete'));
		if (asks) {
			const values = { count, name: first.name, shape: deleteShape(items, mode) };
			const answer = await this.#ask(
				mode === 'trash'
					? {
							checkbox: this.#format(fileExplorerMessages.deleteDoNotAskAgain),
							detail: this.#format(fileExplorerMessages.deleteRestoreFromTrash, { count, os }),
							focus: 'primary',
							message: this.#format(fileExplorerMessages.deleteQuestion, values),
							names: this.#names(items),
							primary,
						}
					: {
							detail: deleteDetail,
							focus: 'cancel',
							message: this.#format(fileExplorerMessages.deletePermanentlyQuestion, values),
							names: this.#names(items),
							primary,
						},
			);
			if (answer.confirmed && answer.checked) {
				void this.#settings?.set('explorer.confirm_delete', false);
			}
			if (!answer.confirmed) return;
		}
		const signal = this.#aborted.signal;
		const removal = await this.#remove(this.#session.mutations, paths, mode, ignoreMissing, signal);
		if (signal.aborted) return;
		if (removal.deleted.length > 0) {
			this.#operations.tabs.deleted(this.#workspaceId, removal.deleted, rules);
		}
		this.#settleLater(parentsOf(paths, rules));
		if (removal.failure === null) {
			if (removal.stashes.length > 0) {
				this.#stack().push(
					this.#deleteElement(paths, removal.stashes, mode, ignoreMissing, first.name, rules),
				);
			}
			return;
		}
		const retry =
			mode === 'trash'
				? await this.#ask({
						detail: deleteDetail,
						focus: 'cancel',
						message: this.#format(fileExplorerMessages.deleteTrashFailed, { os }),
						names: [],
						primary: this.#format(fileExplorerMessages.deleteTrashFailedConfirm),
					})
				: await this.#ask({
						detail: '',
						focus: 'primary',
						message: this.#format(fileExplorerMessages.deleteFailed, {
							name: filePathName(removal.failure.path ?? first.path, rules),
							reason: this.#format(mutationFailureReason(removal.failure.error)),
						}),
						names: [],
						primary: this.#format(fileExplorerMessages.deleteRetry),
					});
		if (retry.confirmed) await this.#delete(items, rules, 'permanent', true, true);
	}

	/** VS Code's list of names in a question: ten at most, then how many more, when several. */
	#names(items: readonly ExplorerItem[]): readonly ExplorerQuestionName[] {
		if (items.length < 2) return [];
		const names = items
			.slice(0, NAMED_FILES)
			.map((item): ExplorerQuestionName => ({ key: item.path, text: item.name }));
		const more = items.length - NAMED_FILES;
		if (more > 0) {
			names.push({
				key: '',
				text: this.#format(fileExplorerMessages.deleteMoreFiles, { count: more }),
			});
		}
		return names;
	}

	/**
	 * Deletes items with what an undo recreates, `ignoreMissing` passing over those already gone,
	 * as VS Code's retry does.
	 */
	async #remove(
		mutations: FileMutationPort,
		paths: readonly string[],
		mode: DeleteMode,
		ignoreMissing: boolean,
		signal: AbortSignal,
	): Promise<Removal> {
		const deleted: string[] = [];
		const stashes: string[] = [];
		let failure: Failure | null = null;
		for (const chunk of chunks(paths, REQUEST_ITEMS)) {
			const result: FileResult<FileDeleted> = await mutations.delete(
				{ capture: true, mode, paths: chunk, requestId: mutationRequestId() },
				signal,
			);
			if (result.kind === 'error') {
				failure ??= { error: result.error, path: chunk[0] ?? null };
				continue;
			}
			if (result.value.stash !== null) stashes.push(result.value.stash);
			for (const item of result.value.items) {
				if (item.error === null) deleted.push(item.path);
				else if (!(ignoreMissing && item.error.code === 'not-found')) {
					failure ??= { error: item.error, path: item.path };
				}
			}
		}
		return { deleted, failure, stashes };
	}

	/**
	 * Deletes what an undo takes away, to the trash where the machine has one, as VS Code's bulk
	 * edits delete what they undo; `capture` keeps what a redo brings back.
	 */
	async #discard(
		mutations: FileMutationPort,
		paths: readonly string[],
		capture: boolean,
		signal: AbortSignal,
	): Promise<{ readonly error: FileError | null; readonly stashes: readonly string[] }> {
		const stashes: string[] = [];
		for (const chunk of chunks(paths, REQUEST_ITEMS)) {
			let mode: DeleteMode = 'trash';
			for (;;) {
				const result = await mutations.delete(
					{ capture, mode, paths: chunk, requestId: mutationRequestId() },
					signal,
				);
				const failure = firstFailure(
					result.kind === 'error' ? result : { kind: 'ok', value: result.value.items },
				);
				if (mode === 'trash' && failure?.error.code === 'trash-unavailable') {
					mode = 'permanent';
					continue;
				}
				if (failure !== null) return { error: failure.error, stashes };
				if (result.kind === 'ok' && result.value.stash !== null) stashes.push(result.value.stash);
				break;
			}
		}
		return { error: null, stashes };
	}

	async #restore(
		mutations: FileMutationPort,
		stashes: readonly string[],
		signal: AbortSignal,
	): Promise<FileError | null> {
		for (const stash of stashes) {
			const failure = firstFailure(
				await mutations.restore({ requestId: mutationRequestId(), stash }, signal),
			);
			if (failure !== null) return failure.error;
		}
		return null;
	}

	async #renameAll(
		mutations: FileMutationPort,
		moves: readonly ExplorerMovedFile[],
		rules: FilePathRules,
		signal: AbortSignal,
	): Promise<FileError | null> {
		try {
			for (const move of moves) {
				const result = await mutations.rename(
					{ from: move.from, requestId: mutationRequestId(), to: move.to },
					signal,
				);
				if (result.kind === 'error') return result.error;
				this.#operations.tabs.moved(this.#workspaceId, [move], rules);
			}
			return null;
		} finally {
			this.#settleLater(
				parentsOf(
					moves.flatMap(({ from, to }) => [from, to]),
					rules,
				),
			);
		}
	}

	#createElement(
		path: string,
		name: string,
		type: 'directory' | 'file',
		rules: FilePathRules,
	): FileUndoElement {
		const parents = parentsOf([path], rules);
		return {
			confirmBeforeUndo: true,
			label: this.#format(fileExplorerMessages.undoCreate, { name }),
			redo: (signal) =>
				this.#held(async (mutations) => {
					const result = await mutations.create(
						{ path, requestId: mutationRequestId(), type },
						signal,
					);
					this.#settleLater(parents);
					return result.kind === 'error' ? result.error : null;
				}),
			resources: [filePathKey(path, rules)],
			source: UNDO_SOURCE,
			undo: (signal) =>
				this.#held(async (mutations) => {
					const { error } = await this.#discard(mutations, [path], false, signal);
					if (error === null) this.#operations.tabs.deleted(this.#workspaceId, [path], rules);
					this.#settleLater(parents);
					return error;
				}),
		};
	}

	#renameElement(
		moves: readonly ExplorerMovedFile[],
		label: string,
		rules: FilePathRules,
	): FileUndoElement {
		const back = moves.map(({ from, to }) => ({ from: to, to: from })).reverse();
		return {
			confirmBeforeUndo: false,
			label,
			redo: (signal) => this.#held((mutations) => this.#renameAll(mutations, moves, rules, signal)),
			resources: moves.flatMap(({ from, to }) => [
				filePathKey(from, rules),
				filePathKey(to, rules),
			]),
			source: UNDO_SOURCE,
			undo: (signal) => this.#held((mutations) => this.#renameAll(mutations, back, rules, signal)),
		};
	}

	#moveElement(moves: readonly ExplorerMovedFile[], rules: FilePathRules): FileUndoElement {
		const [first] = moves;
		const label = this.#format(fileExplorerMessages.undoMove, {
			count: moves.length,
			name: first === undefined ? '' : filePathName(first.to, rules),
		});
		return this.#renameElement(moves, label, rules);
	}

	#copyElement(copies: readonly ExplorerMovedFile[], rules: FilePathRules): FileUndoElement {
		const [first] = copies;
		const paths = copies.map(({ to }) => to);
		const parents = parentsOf(paths, rules);
		let stashes: readonly string[] = [];
		return {
			confirmBeforeUndo: true,
			label: this.#format(fileExplorerMessages.undoPaste, {
				count: copies.length,
				name: first === undefined ? '' : filePathName(first.to, rules),
			}),
			redo: (signal) =>
				this.#held(async (mutations) => {
					const error = await this.#restore(mutations, stashes, signal);
					this.#settleLater(parents);
					return error;
				}),
			resources: copies.flatMap(({ from, to }) => [
				filePathKey(to, rules),
				filePathKey(from, rules),
			]),
			source: UNDO_SOURCE,
			undo: (signal) =>
				this.#held(async (mutations) => {
					const discarded = await this.#discard(mutations, paths, true, signal);
					if (discarded.error === null) {
						stashes = discarded.stashes;
						this.#operations.tabs.deleted(this.#workspaceId, paths, rules);
					}
					this.#settleLater(parents);
					return discarded.error;
				}),
		};
	}

	#deleteElement(
		paths: readonly string[],
		deleted: readonly string[],
		mode: DeleteMode,
		ignoreMissing: boolean,
		name: string,
		rules: FilePathRules,
	): FileUndoElement {
		const parents = parentsOf(paths, rules);
		let stashes = deleted;
		return {
			confirmBeforeUndo: false,
			label: this.#format(fileExplorerMessages.undoDelete, { count: paths.length, name }),
			redo: (signal) =>
				this.#held(async (mutations) => {
					const removal = await this.#remove(mutations, paths, mode, ignoreMissing, signal);
					if (removal.deleted.length > 0) {
						this.#operations.tabs.deleted(this.#workspaceId, removal.deleted, rules);
					}
					this.#settleLater(parents);
					if (removal.failure !== null) return removal.failure.error;
					stashes = removal.stashes;
					return null;
				}),
			resources: paths.map((path) => filePathKey(path, rules)),
			source: UNDO_SOURCE,
			undo: (signal) =>
				this.#held(async (mutations) => {
					const error = await this.#restore(mutations, stashes, signal);
					this.#settleLater(parents);
					return error;
				}),
		};
	}
}
