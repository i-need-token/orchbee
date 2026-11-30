import type { FileBarFileOperations } from '../../file-bar';
import {
	fileTabMoves,
	fileTabPath,
	fileTabsWithin,
	type FileOverlayStore,
	type FileTabContents,
} from '../../file-overlay';
import { filePathKey, type FileSessionHold, type FileSessionRegistry } from '../../file-session';
import type { WorkbenchWorkspaceTabs } from './useWorkbenchFileOverlay';
import { WorkbenchFileUndo } from './WorkbenchFileUndo';
import { WorkbenchReplacePreviews } from './WorkbenchReplacePreviews';

type Clipboard = FileBarFileOperations['clipboard'];
type CopiedFiles = NonNullable<ReturnType<Clipboard['get']>>;

interface WorkbenchFileOperationsOptions {
	/** The content behind a Workspace's tabs in its overlay `store`, once anything asked for it. */
	readonly contentsOf: (workspaceId: string, store: FileOverlayStore) => FileTabContents | null;
	/** The Client's file sessions, which an undo holds while it runs; null without a file backend. */
	readonly sessions: FileSessionRegistry | null;
	/** A Workspace's overlay tabs. */
	readonly tabsOf: (workspaceId: string) => WorkbenchWorkspaceTabs;
}

/**
 * What the views' file operations share with the window: the window's Explorer clipboard, each
 * Workspace's overlay tabs, which follow the files moved and close for the files deleted, and each
 * Workspace's undo stack and replace previews, which live while the Workspace does.
 */
export class WorkbenchFileOperations implements FileBarFileOperations {
	#copied: CopiedFiles | null = null;
	readonly #listeners = new Set<() => void>();
	readonly #options: WorkbenchFileOperationsOptions;
	readonly #previews = new Map<string, WorkbenchReplacePreviews>();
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
		deleted: (workspaceId, paths, rules) => {
			const tabs = this.#options.tabsOf(workspaceId);
			const ids = fileTabsWithin(tabs.store.state.getState().tabs.tabs, paths, rules).map(
				(tab) => tab.id,
			);
			if (ids.length > 0) tabs.dispatch({ ids, type: 'tabs-discarded' });
		},
		moved: (workspaceId, moves, rules) => {
			const tabs = this.#options.tabsOf(workspaceId);
			// The content follows the tabs and carries their unsaved edits; without it they hold none.
			const contents = this.#options.contentsOf(workspaceId, tabs.store);
			if (contents !== null) {
				contents.retarget(moves, rules);
				return;
			}
			const retargeted = fileTabMoves(tabs.store.state.getState().tabs.tabs, moves, rules);
			if (retargeted.length > 0) tabs.dispatch({ moves: retargeted, type: 'tabs-retargeted' });
		},
		unsaved: (workspaceId, paths, rules) => {
			const { tabs } = this.#options.tabsOf(workspaceId).store.state.getState().tabs;
			const files = new Map<string, string>();
			for (const tab of fileTabsWithin(tabs, paths, rules)) {
				if (!tab.unsaved) continue;
				const path = fileTabPath(tab.input);
				files.set(filePathKey(path, rules), path);
			}
			return [...files.values()];
		},
	};

	constructor(options: WorkbenchFileOperationsOptions) {
		this.#options = options;
	}

	hold(workspaceId: string): FileSessionHold | null {
		return this.#options.sessions?.hold(workspaceId) ?? null;
	}

	previews(workspaceId: string): WorkbenchReplacePreviews {
		let previews = this.#previews.get(workspaceId);
		if (previews === undefined) {
			previews = new WorkbenchReplacePreviews(() => this.#options.tabsOf(workspaceId));
			this.#previews.set(workspaceId, previews);
		}
		return previews;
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
}
