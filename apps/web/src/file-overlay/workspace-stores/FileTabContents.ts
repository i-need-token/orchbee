import type { CodeEditorOverlayDocuments, CodeEditorOverlayHold } from '../../code-editor';
import type { FilePathRules, FileResource, FileSessionRegistry } from '../../file-session';
import type { FileTabMultiDiff } from '../file-tab-inputs';
import { fileTabId, fileTabMoves, type FileTabMove } from '../model';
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
 * Source Control opened holds its documents from its content, only while it shows. A new file's tab
 * holds a document of its own, which goes with the tab. Each tab shows whether its text document
 * holds unsaved edits, as VS Code's tab shows its dirty model, and whether its file is gone from
 * disk, as VS Code decorates an orphaned file's tab.
 */
export class FileTabContents {
	/** Tabs that show their file in the text editor whatever its name, by Open in Text Editor. */
	private readonly asText = new Set<string>();
	/**
	 * The unsaved text of files moved from within Orchbee, by the moved file's key, which its tab's
	 * new document takes as an edit once it loads.
	 */
	private readonly carried = new Map<string, string>();
	private disposed = false;
	private documents: CodeEditorOverlayDocuments | null = null;
	/** A retarget is moving tabs, whose documents are followed once it is through. */
	private retargeting = false;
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

	/**
	 * Moves the tabs of files moved or renamed from within Orchbee to their new paths, as VS Code's
	 * editors follow such a move, keeping each one's unsaved edits: the moved tab's new document takes
	 * the old one's text as an edit once it loads, and the old document goes with the old tab.
	 */
	public retarget(moves: readonly FileTabMove[], rules: FilePathRules): void {
		if (this.disposed) return;
		const retargeted = fileTabMoves(this.store.state.getState().tabs.tabs, moves, rules);
		if (retargeted.length === 0) return;
		// A rename that changes only case keeps the tab, whose document stays with it.
		const moved = retargeted.filter(({ id, input }) => fileTabId(input) !== id);
		const texts = new Map<string, string>();
		for (const { id, input } of moved) {
			const state = this.textDocument(id)?.getState();
			if (state?.kind === 'text' && state.unsaved) {
				texts.set(input.resource.key, state.model.getValue());
			}
		}
		// The old documents go only once the moved tabs know what they carry.
		this.retargeting = true;
		try {
			this.store.dispatch({ moves: retargeted, type: 'tabs-retargeted' });
		} finally {
			this.retargeting = false;
		}
		// A tab whose new place another tab took stays where it was, with its own document.
		const open = new Set(this.store.state.getState().tabs.tabs.map((tab) => tab.id));
		for (const { id, input } of moved) {
			const movedId = fileTabId(input);
			if (open.has(id) || !open.has(movedId)) continue;
			const text = texts.get(input.resource.key);
			if (text !== undefined) this.carried.set(input.resource.key, text);
			if (this.asText.has(id)) this.asText.add(movedId);
		}
		this.follow();
	}

	/**
	 * Shows the file a tab's text was saved as in the tab's place, pinned and where the text was left,
	 * as VS Code replaces the editor after Save As, a new file's tab among them. The backend admits
	 * that file as the Save As destination, and its text document reads it in the encoding it was
	 * written in. A diff's tab, or a tab whose place the file's own open tab would take, closes for
	 * that file's tab instead.
	 */
	public savedAs(tabId: string, resource: FileResource, encoding: string): void {
		if (this.disposed) return;
		const { openings, state } = this.store;
		const { tabs } = state.getState().tabs;
		const tab = tabs.find((each) => each.id === tabId);
		if (tab === undefined) return;
		const input = { kind: 'file', resource } as const;
		const id = fileTabId(input);
		const open = tabs.some((each) => each.id === id);
		if (!open) openings.noteSavedAs(input, encoding);
		const held = this.holds.get(tabId);
		if (held?.kind === 'text') held.viewStates.follow(resource.key, held.viewStateKey);
		if ((tab.input.kind === 'file' || tab.input.kind === 'untitled') && !open) {
			this.store.dispatch({ moves: [{ id: tabId, input }], type: 'tabs-retargeted' });
			// The new file holds no unsaved edits, whether or not its tab shows yet.
			this.store.dispatch({ id, type: 'unsaved-changed', unsaved: false });
		} else {
			// What the saved tab's text was saved as holds its edits, so its close drops them.
			this.store.dispatch({ input, preview: false, type: 'file-opened' });
			this.store.dispatch({ ids: [tabId], type: 'tabs-discarded' });
		}
		this.store.dispatch({ id, type: 'tab-kept' });
	}

	/** Open in Text Editor: the tab shows its file in the text editor while it stays open. */
	public openAsText(tabId: string): void {
		if (this.disposed || this.asText.has(tabId)) return;
		this.asText.add(tabId);
		this.takeHold(tabId)?.release();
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
		if (documents === null || this.retargeting) return;
		const { tabs } = this.store.state.getState();
		const open = new Set(tabs.tabs.map((tab) => tab.id));
		// A Map visits on past the entry its loop deletes. The content shows the next tab first, as an
		// editor whose text goes while it has the keys drops them on the page.
		for (const tabId of this.holds.keys()) {
			if (open.has(tabId)) continue;
			const left = this.takeHold(tabId);
			setTimeout(() => left?.release(), 0);
		}
		for (const tabIds of [this.asText, this.restored]) {
			for (const tabId of tabIds) if (!open.has(tabId)) tabIds.delete(tabId);
		}
		// A moved tab with unsaved edits holds its new document at once, which takes them as it loads.
		for (const tab of tabs.tabs) {
			if (tab.input.kind === 'file' && this.carried.has(tab.input.resource.key)) {
				this.hold(documents, tab.id, tab.input.resource);
			}
		}
		const active = tabs.tabs.find((tab) => tab.id === tabs.activeId);
		let shown: FileTabShown | null = null;
		if (active?.input.kind === 'file') {
			const hold = this.hold(documents, active.id, active.input.resource);
			// A rename that changes only case keeps the document under the new spelling.
			const { path } = active.input.resource;
			shown =
				this.shown?.hold === hold && this.shown.path === path
					? this.shown
					: { hold, path, tabId: active.id };
		} else if (active?.input.kind === 'untitled') {
			const { name } = active.input;
			let hold = this.holds.get(active.id);
			if (hold === undefined) {
				hold = documents.openUntitled(name);
				this.holds.set(active.id, hold);
				if (hold.kind === 'text') this.watch(active.id, active.id, hold.document);
			}
			shown = this.shown?.hold === hold ? this.shown : { hold, path: name, tabId: active.id };
		}
		if (shown === this.shown) return;
		this.shown = shown;
		this.notify();
	}

	/** The document a file tab holds, opened the first time it is asked for. */
	private hold(
		documents: CodeEditorOverlayDocuments,
		tabId: string,
		resource: FileResource,
	): CodeEditorOverlayHold {
		const held = this.holds.get(tabId);
		if (held !== undefined) return held;
		const restored = this.restored.delete(tabId);
		const { openings } = this.store;
		const granted = openings.takeGrant(tabId);
		const hold = documents.open(resource, {
			encoding: openings.takeEncoding(tabId) ?? undefined,
			source: restored ? 'restored' : (granted ?? 'tree'),
			text: this.asText.has(tabId),
		});
		this.holds.set(tabId, hold);
		if (hold.kind === 'text') this.watch(tabId, resource.key, hold.document);
		return hold;
	}

	/** Takes a tab's document from it, for the caller to let go of; undefined while it holds none. */
	private takeHold(tabId: string): CodeEditorOverlayHold | undefined {
		this.unwatch.get(tabId)?.();
		this.unwatch.delete(tabId);
		const hold = this.holds.get(tabId);
		this.holds.delete(tabId);
		return hold;
	}

	/**
	 * Shows on the tab whether its text document holds unsaved edits and its file is gone, once the
	 * document has taken any text its file carried from before a move.
	 */
	private watch(tabId: string, key: string, document: FileTabTextDocument): void {
		const report = (): void => {
			let state = document.getState();
			const text = this.carried.get(key);
			if (text !== undefined) {
				// The tab shows the edits it carries until its document has loaded.
				if (state.kind === 'loading') return;
				this.carried.delete(key);
				if (state.kind === 'text') {
					// One step of the new document's undo stack, as an edit typed into it.
					const { model } = state;
					model.pushStackElement();
					model.pushEditOperations([], [{ range: model.getFullModelRange(), text }], () => null);
					model.pushStackElement();
					state = document.getState();
				}
			}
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
