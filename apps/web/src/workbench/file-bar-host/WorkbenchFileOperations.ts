import type { FileBarFileOperations } from '../../file-bar';
import {
	fileChangesMoved,
	fileTabId,
	fileTabMoves,
	fileTabPath,
	fileTabsWithin,
	unsavedFileTabsWithin,
	type FileOverlayStore,
	type FileTab,
	type FileTabContents,
} from '../../file-overlay';
import {
	filePathKey,
	type FilePathRules,
	type FileSessionHold,
	type FileSessionRegistry,
} from '../../file-session';
import type { WorkbenchWorkspaceTabs } from './useWorkbenchFileOverlay';
import { WorkbenchFileUndo } from './WorkbenchFileUndo';
import { WorkbenchReplacePreviews } from './WorkbenchReplacePreviews';

type Clipboard = FileBarFileOperations['clipboard'];
type CopiedFiles = NonNullable<ReturnType<Clipboard['get']>>;
type MovedFile = Parameters<FileBarFileOperations['tabs']['moved']>[2][number];

/** A file operation that runs. */
interface RunningFileOperation {
	/** What an undo would call it. */
	readonly label: string;
	readonly workspaceId: string;
}

interface WorkbenchFileOperationsOptions {
	/** The content behind a Workspace's tabs in its overlay `store`, once anything asked for it. */
	readonly contentsOf: (workspaceId: string, store: FileOverlayStore) => FileTabContents | null;
	/** Brings the window to the front. */
	readonly focusWindow: () => void;
	/** The Client's file sessions, which an undo holds while it runs; null without a file backend. */
	readonly sessions: FileSessionRegistry | null;
	/** The machine a Workspace's tabs of the files on a machine name: none for the Workspace's own. */
	readonly tabMachine: (workspaceId: string, machine: string) => string | undefined;
	/** A Workspace's overlay tabs. */
	readonly tabsOf: (workspaceId: string) => WorkbenchWorkspaceTabs;
}

/**
 * Settles the tabs of what a move replaced: the ones whose place a moved tab takes close, and the
 * others drop their unsaved edits. A merge keeps the edits of the files it left alone, which are not
 * known from those it replaced.
 */
function makeWay(
	tabs: WorkbenchWorkspaceTabs,
	contents: FileTabContents | null,
	move: MovedFile,
	rules: FilePathRules,
	machine: string | undefined,
): void {
	if (move.replaced === undefined) return;
	const open = tabs.store.state.getState().tabs.tabs.filter((tab) => tab.machine === machine);
	const moving = new Set(
		fileTabMoves(open, [move], rules).map(({ input }) => fileTabId(input, machine)),
	);
	// The unsaved edits of a change go to its file's own tab.
	for (const { file, tab } of fileChangesMoved(open, [move], rules)) {
		if (tab.unsaved && file !== null) moving.add(fileTabId(file, machine));
	}
	const closing: string[] = [];
	for (const tab of fileTabsWithin(open, [move.to], rules)) {
		if (tab.input.kind !== 'file' && tab.input.kind !== 'search-file') continue;
		if (moving.has(tab.id)) closing.push(tab.id);
		else if (tab.unsaved && move.replaced === 'replace') {
			void contents?.textDocument(tab.id)?.revert();
		}
	}
	if (closing.length > 0) tabs.dispatch({ ids: closing, type: 'tabs-discarded' });
}

/**
 * What the views' file operations share with the window: the window's Explorer clipboard, each
 * Workspace's overlay tabs, which follow the files moved, or close where they show a change of one,
 * and close for the files deleted, as Go Back's places follow and forget them, the operations that
 * run, and each Workspace's undo stack and replace previews, which live while the Workspace does.
 */
export class WorkbenchFileOperations implements FileBarFileOperations {
	readonly focusWindow: () => void;
	#copied: CopiedFiles | null = null;
	readonly #listeners = new Set<() => void>();
	readonly #options: WorkbenchFileOperationsOptions;
	readonly #previews = new Map<string, WorkbenchReplacePreviews>();
	readonly #running = new Set<RunningFileOperation>();
	readonly #runningListeners = new Set<() => void>();
	readonly #stacks = new Map<string, WorkbenchFileUndo>();

	readonly clipboard: Clipboard = {
		get: () => this.#copied,
		set: (files) => {
			if (files === this.#copied) return;
			this.#copied = files;
			for (const listener of this.#listeners) listener();
		},
		subscribe: (listener) => {
			this.#listeners.add(listener);
			return () => {
				this.#listeners.delete(listener);
			};
		},
	};

	readonly tabs: FileBarFileOperations['tabs'] = {
		deleted: (workspaceId, on, paths, rules) => {
			const tabs = this.#options.tabsOf(workspaceId);
			const open = this.tabsOn(workspaceId, on);
			tabs.store.history.deleted(paths, rules, this.#options.tabMachine(workspaceId, on));
			const closing = fileTabsWithin(open, paths, rules);
			if (closing.length === 0) return;
			// A comparison that goes with the file on its left leaves the edits of the one on its right.
			const lost = new Set(unsavedFileTabsWithin(open, paths, rules));
			const contents = this.#options.contentsOf(workspaceId, tabs.store);
			contents?.keepEdits(
				closing.filter((tab) => !lost.has(tab)),
				closing,
			);
			tabs.dispatch({ ids: closing.map((tab) => tab.id), type: 'tabs-discarded' });
		},
		moved: (workspaceId, on, moves, rules) => {
			const tabs = this.#options.tabsOf(workspaceId);
			const machine = this.#options.tabMachine(workspaceId, on);
			const onMachine = (): readonly FileTab[] => this.tabsOn(workspaceId, on);
			// The content follows the tabs and carries their unsaved edits; without it they hold none.
			const contents = this.#options.contentsOf(workspaceId, tabs.store);
			tabs.store.history.moved(moves, rules, machine);
			for (const move of moves) makeWay(tabs, contents, move, rules, machine);
			const changes = fileChangesMoved(onMachine(), moves, rules);
			if (contents !== null) {
				contents.retarget(moves, rules, machine);
			} else {
				const retargeted = fileTabMoves(onMachine(), moves, rules);
				if (retargeted.length > 0) tabs.dispatch({ moves: retargeted, type: 'tabs-retargeted' });
			}
			if (changes.length > 0) {
				tabs.dispatch({ ids: changes.map(({ tab }) => tab.id), type: 'tabs-discarded' });
			}
		},
		unsaved: (workspaceId, on, paths, rules) => {
			const files = new Map<string, string>();
			for (const tab of unsavedFileTabsWithin(this.tabsOn(workspaceId, on), paths, rules)) {
				const path = fileTabPath(tab.input);
				files.set(filePathKey(path, rules), path);
			}
			return [...files.values()];
		},
	};

	constructor(options: WorkbenchFileOperationsOptions) {
		this.focusWindow = options.focusWindow;
		this.#options = options;
	}

	/** A Workspace's tabs of the files on a machine, where alone a path names them. */
	tabsOn(workspaceId: string, machine: string): readonly FileTab[] {
		const on = this.#options.tabMachine(workspaceId, machine);
		const { tabs } = this.#options.tabsOf(workspaceId).store.state.getState().tabs;
		return tabs.filter((tab) => tab.machine === on);
	}

	/** Hears each operation that begins or ends; bound. */
	readonly subscribeRunning = (listener: () => void): (() => void) => {
		this.#runningListeners.add(listener);
		return () => {
			this.#runningListeners.delete(listener);
		};
	};

	begin(workspaceId: string, label: string): () => void {
		const operation = { label, workspaceId };
		this.#running.add(operation);
		this.#runningChanged();
		return () => {
			if (this.#running.delete(operation)) this.#runningChanged();
		};
	}

	hold(workspaceId: string, terminal: string | null): FileSessionHold | null {
		return this.#options.sessions?.hold(workspaceId, terminal) ?? null;
	}

	previews(workspaceId: string): WorkbenchReplacePreviews {
		let previews = this.#previews.get(workspaceId);
		if (previews === undefined) {
			previews = new WorkbenchReplacePreviews(() => this.#options.tabsOf(workspaceId));
			this.#previews.set(workspaceId, previews);
		}
		return previews;
	}

	/** The operations that run, in the Workspaces named or in all, the oldest first. */
	running(workspaceIds: ReadonlySet<string> | null): readonly RunningFileOperation[] {
		return [...this.#running].filter(({ workspaceId }) => workspaceIds?.has(workspaceId) !== false);
	}

	undo(workspaceId: string): WorkbenchFileUndo {
		let stack = this.#stacks.get(workspaceId);
		if (stack === undefined) {
			stack = new WorkbenchFileUndo();
			this.#stacks.set(workspaceId, stack);
		}
		return stack;
	}

	/** Forgets the undo stacks and replace previews of Workspaces that are gone. */
	retain(workspaceIds: ReadonlySet<string>): void {
		for (const [workspaceId, stack] of this.#stacks) {
			if (workspaceIds.has(workspaceId)) continue;
			this.#stacks.delete(workspaceId);
			stack.dispose();
		}
		for (const [workspaceId, previews] of this.#previews) {
			if (workspaceIds.has(workspaceId)) continue;
			this.#previews.delete(workspaceId);
			previews.dispose();
		}
	}

	dispose(): void {
		for (const stack of this.#stacks.values()) stack.dispose();
		this.#stacks.clear();
		for (const previews of this.#previews.values()) previews.dispose();
		this.#previews.clear();
		this.#listeners.clear();
		this.#copied = null;
	}

	#runningChanged(): void {
		for (const listener of this.#runningListeners) listener();
	}
}
