import type { CodeEditorOverlayDocuments, CodeEditorOverlayHold } from '../../code-editor';
import type { FileSessionRegistry } from '../../file-session';
import type { FileTabMultiDiff } from '../file-tab-inputs';
import type { FileOverlayStore } from './FileOverlayRegistry';

/** Holds the Workspace's file session for the documents. */
type FileTabSessionLease = () => ReturnType<FileSessionRegistry['hold']>;

/** A file tab's text document, which saves the file. */
export type FileTabTextDocument = Extract<
	CodeEditorOverlayHold,
	{ readonly kind: 'text' }
>['document'];

/** What the content area shows: the active tab's file and the document it holds. */
export interface FileTabShown {
	readonly hold: CodeEditorOverlayHold;
	/** The file's path, as the Workspace's file session names it. */
	readonly path: string;
	readonly tabId: string;
}

/**
 * The content behind one Workspace's file tabs. A tab holds its file's document from the first time
 * it is active, as VS Code resolves an editor's model when the editor first shows, until it leaves
 * the row, closed or replaced as the preview, so switching back to it shows the document as it was.
 * Documents come from the code editor, which loads with the content area, so no tab holds one until
 * it is attached; from then on the tabs are followed whether the overlay shows or not. A change that
 * Source Control opened holds its documents from its content, only while it shows. Each tab shows
 * whether its text document holds unsaved edits, as VS Code's tab shows its dirty model, and whether
 * its file is gone from disk, as VS Code decorates an orphaned file's tab.
 */
export class FileTabContents {
	/** Tabs that show their file in the text editor whatever its name, by Open in Text Editor. */
	private readonly asText = new Set<string>();
	private disposed = false;
	private documents: CodeEditorOverlayDocuments | null = null;
	private readonly holds = new Map<string, CodeEditorOverlayHold>();
	private readonly lease: FileTabSessionLease;
	private readonly listeners = new Set<() => void>();
	/** Restored tabs not yet shown, whose files the backend admits as restored ones. */
	private readonly restored: Set<string>;
	/** Multi-diff opens whose list has been scrolled to the change they name. */
	private readonly revealed = new WeakSet<FileTabMultiDiff>();
	private shown: FileTabShown | null = null;
	private unfollow: (() => void) | null = null;
	/** By tab: stops reporting its text document's unsaved edits on it. */
	private readonly unwatch = new Map<string, () => void>();
	public readonly store: FileOverlayStore;

	public constructor(store: FileOverlayStore, lease: FileTabSessionLease) {
		this.lease = lease;
		this.store = store;
		this.restored = new Set(store.state.getInitialState().tabs.tabs.map((tab) => tab.id));
	}

	/**
	 * What the content area shows now; null without tabs, until the documents are attached, and while
	 * a change Source Control opened is active, whose content holds its documents itself.
	 */
	public readonly getShown = (): FileTabShown | null => this.shown;

	/** The documents, once the code editor has loaded and they are attached. */
	public readonly getDocuments = (): CodeEditorOverlayDocuments | null => this.documents;

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	/** Gives the tabs their documents once the code editor has loaded; later calls change nothing. */
	public attach(create: (lease: FileTabSessionLease) => CodeEditorOverlayDocuments): void {
		if (this.documents !== null || this.disposed) return;
		this.documents = create(this.lease);
		this.unfollow = this.store.state.subscribe(() => this.follow());
		this.follow();
		this.notify();
	}

	/**
	 * Whether a multi-diff open is yet to scroll its list to the change it names, which it does once,
	 * as VS Code's multi-diff reveals it as it opens rather than each time it shows again.
	 */
	public takeReveal(open: FileTabMultiDiff): boolean {
		if (this.revealed.has(open)) return false;
		this.revealed.add(open);
		return true;
	}

	/** The text document a tab holds, which saves its file; null while it holds none. */
	public textDocument(tabId: string): FileTabTextDocument | null {
		const hold = this.holds.get(tabId);
		return hold?.kind === 'text' ? hold.document : null;
	}

	/** Open in Text Editor: the tab shows its file in the text editor while it stays open. */
	public openAsText(tabId: string): void {
		if (this.disposed || this.asText.has(tabId)) return;
		this.asText.add(tabId);
		this.release(tabId);
		this.follow();
	}

	/** Lets go of every document, as the Workspace's tabs go with it. */
	public dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.unfollow?.();
		this.unfollow = null;
		for (const stop of this.unwatch.values()) stop();
		this.unwatch.clear();
		this.holds.clear();
		this.documents?.dispose();
		this.documents = null;
		this.shown = null;
		this.notify();
		this.listeners.clear();
	}

	/** Lets go of the documents of tabs that left the row, and holds the active tab's. */
	private follow(): void {
		const { documents } = this;
		if (documents === null) return;
		const { tabs } = this.store.state.getState();
		const open = new Set(tabs.tabs.map((tab) => tab.id));
		// A Map visits on past the entry its loop deletes.
		for (const tabId of this.holds.keys()) if (!open.has(tabId)) this.release(tabId);
		for (const tabIds of [this.asText, this.restored]) {
			for (const tabId of tabIds) if (!open.has(tabId)) tabIds.delete(tabId);
		}
		const active = tabs.tabs.find((tab) => tab.id === tabs.activeId);
		let shown: FileTabShown | null = null;
		if (active?.input.kind === 'file') {
			let hold = this.holds.get(active.id);
			if (hold === undefined) {
				hold = documents.open(active.input.resource, {
					source: this.restored.delete(active.id) ? 'restored' : 'tree',
					text: this.asText.has(active.id),
				});
				this.holds.set(active.id, hold);
				if (hold.kind === 'text') this.watch(active.id, hold.document);
			}
			shown =
				this.shown?.hold === hold
					? this.shown
					: { hold, path: active.input.resource.path, tabId: active.id };
		}
		if (shown === this.shown) return;
		this.shown = shown;
		this.notify();
	}

	private release(tabId: string): void {
		this.unwatch.get(tabId)?.();
		this.unwatch.delete(tabId);
		this.holds.get(tabId)?.release();
		this.holds.delete(tabId);
	}

	/** Shows on the tab whether its text document holds unsaved edits and its file is gone. */
	private watch(tabId: string, document: FileTabTextDocument): void {
		const report = (): void => {
			const state = document.getState();
			const unsaved = state.kind === 'text' && state.unsaved;
			const deleted = state.kind === 'text' && state.deleted;
			const tab = this.store.state.getState().tabs.tabs.find((each) => each.id === tabId);
			if (tab === undefined) return;
			// Tracking either asks nothing of the Workbench, so no effect follows.
			if (tab.unsaved !== unsaved) {
				this.store.dispatch({ id: tabId, type: 'unsaved-changed', unsaved });
			}
			if (tab.deleted !== deleted) {
				this.store.dispatch({ deleted, id: tabId, type: 'deleted-changed' });
			}
		};
		this.unwatch.set(tabId, document.subscribe(report));
		report();
	}

	private notify(): void {
		for (const listener of this.listeners) listener();
	}
}
