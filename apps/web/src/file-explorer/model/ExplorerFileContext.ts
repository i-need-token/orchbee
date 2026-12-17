import type { ActionScope } from '@orchbee/actions';
import { fileExplorerMessages, type MessageDescriptor } from '@orchbee/i18n';

import type { FileOverlayOpenFile } from '../../file-overlay';
import {
	type FilePathRules,
	type FileUndoStack,
	type FileWorkspaceSession,
	filePathKey,
} from '../../file-session';
import { readSetting, type UserSettingsControl } from '../../user-settings';
import type { ExplorerFileOperations } from '../types/explorer-file-operations';
import type { FileExplorerNotifications } from '../types/file-explorer-notifications';
import { explorerContext } from './explorerContext';
import { explorerFocusedItem } from './explorerFocusedItem';
import type { ExplorerFileProgress } from './ExplorerFileProgress';
import type { ExplorerItem } from './explorer-item';
import type {
	ExplorerAnswer,
	ExplorerQuestion,
	ExplorerQuestionName,
	ExplorerQuestions,
} from './ExplorerQuestions';
import type { ExplorerTree, ExplorerTreeState } from './ExplorerTree';
import { isNameableItem } from './isNameableItem';

type FormatMessage = (
	descriptor: MessageDescriptor,
	values?: Readonly<Record<string, number | string>>,
) => string;

type ShownTree = Extract<ExplorerTreeState, { readonly kind: 'tree' }>;

/** The questions that Do not ask me again turns off, by the setting that asks them. */
type ExplorerQuestionSetting =
	| 'explorer.confirm_delete'
	| 'explorer.confirm_drag_and_drop'
	| 'explorer.confirm_paste_native';

export interface ExplorerFileContextOptions {
	readonly formatMessage: FormatMessage;
	readonly notifications: FileExplorerNotifications;
	/** Opens a file in the file overlay, where a new, pasted or dropped file opens. */
	readonly openFile: FileOverlayOpenFile;
	readonly operations: ExplorerFileOperations;
	readonly progress: ExplorerFileProgress;
	readonly questions: ExplorerQuestions;
	/** The Explorer's own scope, which opening a file runs in. */
	readonly scope: ActionScope;
	readonly session: FileWorkspaceSession;
	/** The user's settings; without them each keeps its default and is not written. */
	readonly settings: UserSettingsControl | undefined;
	readonly tree: ExplorerTree;
}

/** What the window knows of an operation while it runs. */
interface ExplorerFileRunOptions {
	/** Offers to call the operation off, in a card that says this. */
	readonly cancellable?: string | undefined;
	/**
	 * What an undo would call the operation, by which the window asks before it goes, as VS Code asks
	 * while a bulk edit runs; absent for what only reads.
	 */
	readonly label?: string | undefined;
}

/** A file operation as it runs. */
export interface ExplorerFileRun {
	/** Aborts once the person calls the operation off, which then ends between its requests. */
	readonly cancelled: AbortSignal;
	/** The signal of its requests, each of which runs to its end. */
	readonly requests: AbortSignal;
	readonly session: FileWorkspaceSession;
}

/** How long an operation that can be called off runs before a card offers it. */
const CANCEL_DELAY_MILLISECONDS = 800;
/** How many names a question lists, as VS Code's dialogs name at most. */
const NAMED_FILES = 10;

/**
 * What the file operations on one Workspace's tree share: the tree and its session, the Workspace's
 * undo stack, the overlay's tabs, and the questions, reports and settings. An operation that is
 * running outlives its tree; its questions go with the tree.
 */
export class ExplorerFileContext {
	readonly format: FormatMessage;
	readonly operations: ExplorerFileOperations;
	/** The terminal whose files the tree shows, by its Presentation; null for its Workspace's own. */
	readonly terminal: string | null;
	readonly tree: ExplorerTree;
	readonly workspaceId: string;
	readonly #disposed = new AbortController();
	readonly #notifications: FileExplorerNotifications;
	readonly #openFile: FileOverlayOpenFile;
	readonly #progress: ExplorerFileProgress;
	readonly #questions: ExplorerQuestions;
	readonly #scope: ActionScope;
	readonly #session: FileWorkspaceSession;
	readonly #settings: UserSettingsControl | undefined;

	constructor(options: ExplorerFileContextOptions) {
		this.format = options.formatMessage;
		this.operations = options.operations;
		this.terminal = options.session.terminal;
		this.tree = options.tree;
		this.workspaceId = options.session.workspaceId;
		this.#notifications = options.notifications;
		this.#openFile = options.openFile;
		this.#progress = options.progress;
		this.#questions = options.questions;
		this.#scope = options.scope;
		this.#session = options.session;
		this.#settings = options.settings;
	}

	/** Whether the session may change files. */
	get editable(): boolean {
		return this.#session.capabilities.has('files-edit');
	}

	/** The machine that holds the tree's files. */
	get machine(): string {
		return this.#session.machine;
	}

	/** Aborts once the tree goes, with the questions asked about it. */
	get signal(): AbortSignal {
		return this.#disposed.signal;
	}

	/** The Workspace's undo stack for its files. */
	get stack(): FileUndoStack {
		return this.operations.undo(this.workspaceId);
	}

	/** The tree while it shows. */
	shown(): ShownTree | null {
		const { state } = this.tree;
		return state.kind === 'tree' ? state : null;
	}

	/** The items VS Code's commands for several items act on, the root and new rows left out. */
	contextItems(): readonly ExplorerItem[] {
		const shown = this.shown();
		return shown === null ? [] : explorerContext(shown).filter(isNameableItem);
	}

	/** The item VS Code's commands for one item act on, while it can be named. */
	focusedItem(): ExplorerItem | null {
		const shown = this.shown();
		const item = shown === null ? null : explorerFocusedItem(shown.model);
		return item !== null && isNameableItem(item) ? item : null;
	}

	/**
	 * Makes the items a person copied or cut the connection's clipboard, which a paste of any
	 * Workspace on the machine may then read; none clears it.
	 */
	shareClipboard(paths: readonly string[], cut: boolean): void {
		void this.#session.mutations.clipboard(paths, cut);
	}

	/**
	 * Runs an operation in the Workspace's session, which it keeps open, so that it runs to its end
	 * while another Workspace shows, as VS Code's runs on while its Explorer is hidden. The Explorer
	 * shows its progress bar once it has run for a moment. One that `cancellable` names can be called
	 * off, from a card that says so and goes when the operation ends.
	 */
	async run<Value>(
		work: (run: ExplorerFileRun) => Promise<Value>,
		{ cancellable, label }: ExplorerFileRunOptions = {},
	): Promise<Value> {
		const hold = this.operations.hold(this.workspaceId, this.terminal);
		const cancel = new AbortController();
		const ended = new AbortController();
		const end = label === undefined ? null : this.operations.begin(this.workspaceId, label);
		const endProgress = this.#progress.start(this.workspaceId);
		const timer =
			cancellable === undefined
				? null
				: setTimeout(() => {
						void this.#offerCancel(cancellable, cancel, ended.signal);
					}, CANCEL_DELAY_MILLISECONDS);
		try {
			return await work({
				cancelled: cancel.signal,
				requests: new AbortController().signal,
				session: hold?.session ?? this.#session,
			});
		} finally {
			if (timer !== null) clearTimeout(timer);
			ended.abort();
			endProgress();
			end?.();
			hold?.release();
		}
	}

	/** Lists folders again at once after an operation changed them, without waiting for them. */
	settleLater(folders: readonly string[]): void {
		void this.tree.settle(folders);
	}

	/** Opens a file's pinned tab, with the keys or without, as its text where `asText` asks for it. */
	open(path: string, rules: FilePathRules, focus: boolean, asText = false): Promise<unknown> {
		return this.#openFile(
			{
				editor: asText ? 'text-editor' : undefined,
				focus,
				preview: false,
				resource: { key: filePathKey(path, rules), path },
				terminal: this.terminal,
				workspaceId: this.workspaceId,
			},
			{ scope: this.#scope, source: 'programmatic' },
		).completion;
	}

	/** Opens several files' pinned tabs, the first active with the keys, as VS Code opens editors. */
	async openAll(paths: readonly string[], rules: FilePathRules): Promise<void> {
		const [first] = paths;
		if (first === undefined) return;
		if (paths.length > 1) {
			for (const path of paths) await this.open(path, rules, false);
		}
		await this.open(first, rules, true);
	}

	/**
	 * Selects the first item a paste brought, and opens it pinned when it is the only one and a file,
	 * while the tree keeps the keys.
	 */
	async showPasted(path: string, only: boolean, rules: FilePathRules): Promise<void> {
		await this.tree.select(path);
		const shown = this.shown();
		if (!only || shown === null || this.signal.aborted) return;
		const item = explorerFocusedItem(shown.model);
		if (item === null || item.directory) return;
		if (filePathKey(item.path, rules) !== filePathKey(path, rules)) return;
		void this.open(path, rules, false);
	}

	/** Reports a failure in a card. */
	report(message: string): void {
		void this.#notifications.notify({ message, severity: 'error' });
	}

	/** Reports a failure in a card that offers one more try while the tree is there; whether it was chosen. */
	async reportWithRetry(message: string, retry: string): Promise<boolean> {
		const answer = await this.#notifications.notify({
			buttons: [retry],
			message,
			severity: 'error',
			signal: this.signal,
		});
		return answer.kind === 'chosen';
	}

	/** Asks a question of the tree's, whose Cancel is `cancel`, or VS Code's Cancel. */
	ask(
		question: Omit<ExplorerQuestion, 'cancel'>,
		cancel = this.format(fileExplorerMessages.questionCancel),
	): Promise<ExplorerAnswer> {
		return this.#questions.ask({ ...question, cancel }, this.signal);
	}

	/**
	 * Asks before an operation while `setting` asks it, and turns the setting off for Do not ask me
	 * again; whether to go ahead.
	 */
	async confirm(
		setting: ExplorerQuestionSetting,
		question: Omit<ExplorerQuestion, 'cancel' | 'checkbox'>,
	): Promise<boolean> {
		if (!readSetting(this.#settings?.getSnapshot().snapshot ?? null, setting)) return true;
		const answer = await this.ask({
			...question,
			checkbox: this.format(fileExplorerMessages.questionDoNotAskAgain),
		});
		if (answer.choice !== 'primary') return false;
		if (answer.checked) void this.#settings?.set(setting, false);
		return true;
	}

	/** Whether a file dropped in from outside opens, VS Code's `explorer.autoOpenDroppedFile`. */
	get opensDropped(): boolean {
		return readSetting(
			this.#settings?.getSnapshot().snapshot ?? null,
			'explorer.auto_open_dropped_file',
		);
	}

	/** Whether the Explorer undoes and redoes its operations, VS Code's `explorer.enableUndo`. */
	get undoes(): boolean {
		return readSetting(this.#settings?.getSnapshot().snapshot ?? null, 'explorer.enable_undo');
	}

	/**
	 * Whether Undo asks before it takes back an operation, VS Code's `explorer.confirmUndo`: at
	 * `verbose` every one, at `default` the `destructive`, whose undo deletes what they made.
	 */
	confirmsUndo(destructive: boolean): boolean {
		const level = readSetting(
			this.#settings?.getSnapshot().snapshot ?? null,
			'explorer.confirm_undo',
		);
		return level === 'verbose' || (level === 'default' && destructive);
	}

	/** VS Code's list of names in a question: ten at most, then how many more, when several. */
	names(
		items: readonly { readonly name: string; readonly path: string }[],
	): readonly ExplorerQuestionName[] {
		if (items.length < 2) return [];
		const names = items
			.slice(0, NAMED_FILES)
			.map((item): ExplorerQuestionName => ({ key: item.path, text: item.name }));
		const more = items.length - NAMED_FILES;
		if (more > 0) {
			names.push({
				key: '',
				text: this.format(fileExplorerMessages.questionMoreFiles, { count: more }),
			});
		}
		return names;
	}

	/** Calls off the questions of a tree that goes; what runs goes on, and its changes stay to undo. */
	dispose(): void {
		this.#disposed.abort();
	}

	async #offerCancel(message: string, cancel: AbortController, ended: AbortSignal): Promise<void> {
		const answer = await this.#notifications.notify({
			buttons: [this.format(fileExplorerMessages.questionCancel)],
			message,
			severity: 'info',
			signal: ended,
		});
		if (answer.kind === 'chosen') cancel.abort();
	}
}
