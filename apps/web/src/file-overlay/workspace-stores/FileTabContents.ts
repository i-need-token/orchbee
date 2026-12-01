import {
	codedViewStateKey,
	type CodeEditorHeldText,
	type CodeEditorOverlayDocuments,
	type CodeEditorOverlayHold,
} from '../../code-editor';
import type { FilePathRules, FileResource, FileSessionRegistry } from '../../file-session';
import { isMarkdownPath, MARKDOWN_LANGUAGE_ID } from '../../markdown-preview';
import type {
	FileTabChangeList,
	FileTabFileInput,
	FileTabInput,
	FileTabMarkdownPreviewInput,
	FileTabSearchEditorInput,
	FileTabSearchFileInput,
} from '../file-tab-inputs';
import {
	fileChangesMoved,
	fileTabFile,
	fileTabId,
	fileTabMoves,
	fileTabPath,
	isSearchEditorPath,
	type FileTab,
	type FileTabMove,
} from '../model';
import type { FileOverlayStore } from './FileOverlayRegistry';
import { FileTabEditsSchema, type FileTabEdits } from './file-tab-edits';
import type { FileTabSearchEditor, FileTabSearchEditorFactory } from './file-tab-search-editor';
import type { FileTabTextDocument } from './file-tab-text-document';

/** Holds the Workspace's file session for the documents. */
type FileTabSessionLease = () => ReturnType<FileSessionRegistry['hold']>;

/** The active tab's file, its own or a change's right side, and the document the tab holds. */
export interface FileTabShown {
	readonly hold: CodeEditorOverlayHold;
	/** Whether the file's Markdown preview shows in place of its text. */
	readonly markdownPreview: boolean;
	/** The file's path, as the Workspace's file session names it. */
	readonly path: string;
	readonly tabId: string;
}

/** Where the Markdown preview that a tab showed last was left. */
export interface FileTabMarkdownPlace {
	/** The view state the preview's scrolling left its file's editor in; another one is newer. */
	readonly editor: unknown;
	/** The previewed file's key. */
	readonly key: string;
	readonly scrollTop: number;
}

/**
 * The tab whose unsaved edits outlive the overlay: a new file's, a search editor's, or the own tab of
 * the file a tab writes; null for a commit's message, which its commit does not outlive.
 */
function heldInput(input: FileTabInput): FileTabEdits['input'] | null {
	if (input.kind === 'untitled' || isSearchInput(input)) return input;
	return input.kind === 'commit-message' ? null : fileTabFile(input);
}

function isSearchInput(
	input: FileTabInput,
): input is FileTabSearchEditorInput | FileTabSearchFileInput {
	return input.kind === 'search-editor' || input.kind === 'search-file';
}

/**
 * The content behind one Workspace's file tabs. A tab holds its file's document from the first time
 * it is active, as VS Code resolves an editor's model when the editor first shows, until it leaves
 * the row, closed or replaced as the preview, so switching back to it shows the document as it was.
 * Documents come from the code editor, which loads with the content area, so no tab holds one until
 * it is attached; from then on the tabs are followed whether the overlay shows or not. A change that
 * Source Control opened holds its documents from its content, only while it shows, except that its
 * tab holds the working tree's file on its right, whose edits outlast the change's showing. A new
 * file's tab holds a document of its own, which goes with the tab, and a commit message's holds its
 * file's, which Git names while the commit waits. A Markdown preview's tab holds the text of the file
 * it previews, and the unlocked one moves to each Markdown file whose text editor becomes active. A
 * search editor's holds the text of its results, apart from any other document of its file, and the
 * search editor itself, which follows the tab as a file takes its place.
 * Each tab shows whether its text document holds unsaved edits, as VS Code's tab shows its dirty
 * model, and whether its file is gone from disk, as VS Code decorates an orphaned file's tab.
 */
export class FileTabContents {
	/** Tabs that show their text's Markdown preview in its place, by Open as Preview. */
	private readonly asMarkdownPreview = new Set<string>();
	/** Tabs that show their file in the text editor whatever its name, by Open in Text Editor. */
	private readonly asText = new Set<string>();
	/** The tab that became active last, until its text has loaded and the preview has followed it. */
	private arrived: string | null = null;
	/**
	 * The unsaved text of files moved from within Orchbee, by the moved file's key, which its tab's
	 * new document takes as an edit once it loads.
	 */
	private readonly carried = new Map<string, CodeEditorHeldText>();
	private disposed = false;
	private documents: CodeEditorOverlayDocuments | null = null;
	/** The unsaved edits that came back with a tab, by its id, until its document takes them. */
	private readonly edits = new Map<string, FileTabEdits>();
	/** A retarget is moving tabs, whose documents are followed once it is through. */
	private retargeting = false;
	private readonly holds = new Map<string, CodeEditorOverlayHold>();
	private readonly lease: FileTabSessionLease;
	private readonly listeners = new Set<() => void>();
	/** Where each tab's Markdown preview was left. */
	private readonly markdownPlaces = new Map<string, FileTabMarkdownPlace>();
	/** Restored tabs not yet shown, whose files the backend admits as restored ones. */
	private readonly restored: Set<string>;
	/** Opens of a list of changes that has been scrolled to the change they name. */
	private readonly revealed = new WeakSet<FileTabChangeList>();
	private readonly searchEditorOf: FileTabSearchEditorFactory;
	/** Each open search editor, by its tab's id. */
	private readonly searchEditors = new Map<string, FileTabSearchEditor>();
	private shown: FileTabShown | null = null;
	private unfollow: (() => void) | null = null;
	/** By tab: stops reporting its text document's unsaved edits on it. */
	private readonly unwatch = new Map<string, () => void>();
	public readonly store: FileOverlayStore;

	public constructor(
		store: FileOverlayStore,
		lease: FileTabSessionLease,
		searchEditorOf: FileTabSearchEditorFactory,
	) {
		this.lease = lease;
		this.searchEditorOf = searchEditorOf;
		this.store = store;
		this.restored = new Set(store.state.getInitialState().tabs.tabs.map((tab) => tab.id));
	}

	/**
	 * What the active tab shows of a file it can write; null without tabs, until the documents are
	 * attached, and while the active tab shows none, as a multi-diff or a version of a file.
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
		const unfollow = [
			this.store.openings.subscribe(() => this.follow()),
			this.store.state.subscribe(() => this.follow()),
		];
		this.unfollow = () => {
			for (const stop of unfollow) stop();
		};
		this.follow();
		this.notify();
	}

	/**
	 * Whether an open of a list of changes is yet to scroll it to the change it names, which it does
	 * once, as VS Code's multi-diff reveals it as it opens rather than each time it shows again.
	 */
	public takeReveal(open: FileTabChangeList): boolean {
		if (this.revealed.has(open)) return false;
		this.revealed.add(open);
		return true;
	}

	/** Where a tab's Markdown preview was left; null before it was scrolled. */
	public markdownPlace(tabId: string): FileTabMarkdownPlace | null {
		return this.markdownPlaces.get(tabId) ?? null;
	}

	/** Keeps where a tab's Markdown preview is while the tab stays open. */
	public keepMarkdownPlace(tabId: string, place: FileTabMarkdownPlace): void {
		const { tabs } = this.store.state.getState().tabs;
		if (tabs.some((tab) => tab.id === tabId)) this.markdownPlaces.set(tabId, place);
	}

	/**
	 * Open as Preview, or Reopen as source file: the tab shows its text's Markdown preview, or its text
	 * again, in the tab's place and with its unsaved edits.
	 */
	public showMarkdownPreview(tabId: string, shown: boolean): void {
		if (this.disposed || this.asMarkdownPreview.has(tabId) === shown) return;
		if (shown) this.asMarkdownPreview.add(tabId);
		else this.asMarkdownPreview.delete(tabId);
		// The text editor that comes back is the active one again, which the preview follows.
		if (!shown) this.arrived = tabId;
		this.follow();
	}

	/** Whether a tab shows Markdown text in the text editor. */
	private isMarkdownEditor(tabId: string): boolean {
		if (this.asMarkdownPreview.has(tabId)) return false;
		const state = this.textDocument(tabId)?.getState();
		return state?.kind === 'text' && state.model.getLanguageId() === MARKDOWN_LANGUAGE_ID;
	}

	/** The text document a tab holds, which saves its file; null while it holds none. */
	public textDocument(tabId: string): FileTabTextDocument | null {
		const hold = this.holds.get(tabId);
		return hold?.kind === 'text' ? hold.document : null;
	}

	/**
	 * The text document that open tabs hold of a file, whichever tab it is; null while none holds it.
	 * A search editor's holds its results, not the file's text.
	 */
	public fileDocument(key: string): FileTabTextDocument | null {
		for (const { id, input } of this.store.state.getState().tabs.tabs) {
			if (input.kind === 'search-file' || fileTabFile(input)?.resource.key !== key) continue;
			const document = this.textDocument(id);
			if (document !== null) return document;
		}
		return null;
	}

	/** An open tab's search editor, made the first time it is asked for; null for any other tab. */
	public searchEditor(tabId: string): FileTabSearchEditor | null {
		const existing = this.searchEditors.get(tabId);
		if (existing !== undefined || this.disposed) return existing ?? null;
		const { tabs } = this.store.state.getState().tabs;
		const input = tabs.find((tab) => tab.id === tabId)?.input;
		if (input === undefined || !isSearchInput(input)) return null;
		const editor = this.searchEditorOf(input);
		this.searchEditors.set(tabId, editor);
		return editor;
	}

	/**
	 * Moves the tabs of files moved or renamed from within Orchbee to their new paths, as VS Code's
	 * editors follow such a move, where each text was left and with its unsaved edits: the moved tab's
	 * new document takes the old one's text as an edit once it loads, and the old document goes with
	 * the old tab. A search editor goes on in its moved tab, whose new document takes its results
	 * unsaved. Edits that only a moved file's change holds go to the file's own tab, which opens
	 * beside the change, as VS Code opens an editor for a file that holds unsaved edits.
	 */
	public retarget(moves: readonly FileTabMove[], rules: FilePathRules): void {
		if (this.disposed) return;
		const { tabs } = this.store.state.getState().tabs;
		const retargeted = fileTabMoves(tabs, moves, rules);
		const changes = fileChangesMoved(tabs, moves, rules);
		if (retargeted.length === 0 && changes.length === 0) return;
		// A rename that changes only case keeps the tab, whose document stays with it.
		const moved = retargeted.filter(({ id, input }) => fileTabId(input) !== id);
		const texts = new Map<string, CodeEditorHeldText>();
		const searches = new Map<string, FileTabEdits>();
		for (const { id, input } of moved) {
			if (input.kind === 'search-file') {
				const edits = this.heldEdits(id);
				if (edits !== null) searches.set(id, edits);
				continue;
			}
			const text = this.textDocument(id)?.held() ?? null;
			if (text !== null) texts.set(input.resource.key, text);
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
			if (input.kind === 'search-file') {
				const edits = searches.get(id);
				if (edits !== undefined) this.edits.set(movedId, { ...edits, input });
				this.moveSearchEditor(id, movedId);
				continue;
			}
			const text = texts.get(input.resource.key);
			if (text !== undefined) this.carried.set(input.resource.key, text);
			if (this.asText.has(id)) this.asText.add(movedId);
			if (this.asMarkdownPreview.has(id) && isMarkdownPath(input.resource.path)) {
				this.asMarkdownPreview.add(movedId);
			}
			const left = this.holds.get(id);
			if (left?.kind === 'text') left.viewStates.follow(input.resource.key, left.viewStateKey);
		}
		for (const { file, tab } of changes) {
			const id = fileTabId(file);
			const text = this.textDocument(tab.id)?.held() ?? null;
			const row = this.store.state.getState().tabs.tabs;
			if (text === null || row.some((each) => each.id === id)) continue;
			this.carried.set(file.resource.key, text);
			this.asText.add(id);
			const index = row.findIndex((each) => each.id === tab.id) + 1;
			this.store.dispatch({
				active: false,
				index,
				input: file,
				sticky: false,
				type: 'tab-restored',
			});
		}
		this.follow();
	}

	/**
	 * Shows the file a tab's text was saved as in the tab's place, pinned and where the text was left,
	 * as VS Code replaces the editor after Save As, a new file's tab and a search editor's among them,
	 * which shows the file in the same search editor; a text saved as a search editor's file shows in
	 * one. The backend admits that file as the Save As destination, and its text document reads it in
	 * the encoding it was written in. A diff's tab, or a tab whose place the file's own open tab would
	 * take, closes for that file's tab instead. Answers what shows the file; null for a tab that is gone.
	 */
	public savedAs(
		tabId: string,
		resource: FileResource,
		encoding: string,
	): FileTabFileInput | FileTabSearchFileInput | null {
		if (this.disposed) return null;
		const { openings, state } = this.store;
		const { tabs } = state.getState().tabs;
		const tab = tabs.find((each) => each.id === tabId);
		if (tab === undefined) return null;
		const searched = isSearchInput(tab.input);
		const search = searched || isSearchEditorPath(resource.path);
		const input = search
			? ({ kind: 'search-file', resource } as const)
			: ({ kind: 'file', resource } as const);
		const id = fileTabId(input);
		const open = tabs.some((each) => each.id === id);
		if (!open) openings.noteSavedAs(input, encoding);
		const held = this.holds.get(tabId);
		if (held?.kind === 'text' && searched === search) {
			const viewStateKey = search ? codedViewStateKey(resource.key) : resource.key;
			held.viewStates.follow(viewStateKey, held.viewStateKey);
		}
		if ((searched || tab.input.kind === 'file' || tab.input.kind === 'untitled') && !open) {
			this.moveSearchEditor(tabId, id);
			if (this.asMarkdownPreview.has(tabId) && isMarkdownPath(resource.path)) {
				this.asMarkdownPreview.add(id);
			}
			this.store.dispatch({ moves: [{ id: tabId, input }], type: 'tabs-retargeted' });
			// The new file holds no unsaved edits, whether or not its tab shows yet.
			this.store.dispatch({ id, type: 'unsaved-changed', unsaved: false });
		} else {
			// What the saved tab's text was saved as holds its edits, so its close drops them.
			this.store.dispatch({ input, preview: false, type: 'file-opened' });
			this.store.dispatch({ ids: [tabId], type: 'tabs-discarded' });
		}
		this.store.dispatch({ id, type: 'tab-kept' });
		return input;
	}

	/**
	 * A tab's unsaved edits, for the overlay that shows it next to take once this one is gone; null
	 * without any, or once the person chose not to save them.
	 */
	public heldEdits(tabId: string): FileTabEdits | null {
		const waiting = this.edits.get(tabId);
		if (waiting !== undefined) return waiting;
		const { activeId, stickyCount, tabs } = this.store.state.getState().tabs;
		const index = tabs.findIndex((tab) => tab.id === tabId);
		const shown = tabs[index]?.input;
		const hold = this.holds.get(tabId);
		if (shown === undefined || hold?.kind !== 'text' || hold.document.wasLetGo) return null;
		const input = heldInput(shown);
		if (input === null) return null;
		// A change's edits are its file's, which the file's own tab holds or brings back beside it.
		const own = input === shown;
		if (!own && tabs.some((tab) => tab.id === fileTabId(input))) return null;
		// A moved file's new document has yet to take the edits it carries.
		const carried = input.kind === 'file' ? this.carried.get(input.resource.key) : undefined;
		const text = carried ?? hold.document.held();
		if (text === null) return null;
		return {
			active: own && tabId === activeId,
			asText: !own || this.asText.has(tabId),
			index: own ? index : index + 1,
			input,
			sticky: own && index < stickyCount,
			text,
			viewState: hold.viewStates.current(hold.viewStateKey) ?? null,
		};
	}

	/**
	 * Takes a tab's unsaved edits from the overlay that showed it before, which `heldEdits` gave: the
	 * tab comes back where it is not open, and its document takes the text, unsaved, as VS Code's hot
	 * exit restores an editor. Edits it cannot read bring nothing back.
	 */
	public restoreEdits(held: unknown): void {
		const parsed = FileTabEditsSchema.safeParse(held);
		if (this.disposed || !parsed.success) return;
		const edits = parsed.data;
		const { active, index, input, sticky } = edits;
		const id = fileTabId(input);
		const open = this.store.state.getState().tabs.tabs.some((tab) => tab.id === id);
		this.edits.set(id, edits);
		if (edits.asText && !this.asText.has(id)) {
			this.asText.add(id);
			this.takeHold(id)?.release();
		}
		// The backend admits its file as it admits a restored tab's.
		if (!open && (input.kind === 'file' || input.kind === 'search-file')) this.restored.add(id);
		this.store.dispatch({ active, index, input, sticky, type: 'tab-restored' });
		this.follow();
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
		for (const editor of this.searchEditors.values()) editor.dispose();
		this.searchEditors.clear();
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
		for (const [tabId, editor] of this.searchEditors) {
			if (open.has(tabId)) continue;
			this.searchEditors.delete(tabId);
			editor.dispose();
		}
		for (const tabIds of [
			this.asMarkdownPreview,
			this.asText,
			this.edits,
			this.markdownPlaces,
			this.restored,
		]) {
			for (const tabId of tabIds.keys()) if (!open.has(tabId)) tabIds.delete(tabId);
		}
		// A tab with unsaved edits its document has yet to take holds it at once, as does one whose
		// conflicts its open resolves.
		for (const tab of tabs.tabs) {
			if (this.store.openings.takeMarkdownPreview(tab.id)) this.asMarkdownPreview.add(tab.id);
			const moved = tab.input.kind === 'file' && this.carried.has(tab.input.resource.key);
			const side = this.store.openings.takeConflicts(tab.id);
			if (!moved && side === null && !this.edits.has(tab.id)) continue;
			const hold = this.hold(documents, tab);
			if (side !== null && hold?.kind === 'text') documents.acceptConflicts(hold.document, side);
		}
		const active = tabs.tabs.find((tab) => tab.id === tabs.activeId);
		let shown: FileTabShown | null = null;
		const hold = active === undefined ? null : this.hold(documents, active);
		if (active !== undefined && hold !== null) {
			// A rename that changes only case keeps the document under the new spelling.
			const path = fileTabPath(active.input);
			const tabId = active.id;
			const markdownPreview = this.asMarkdownPreview.has(tabId);
			shown =
				this.shown?.hold === hold &&
				this.shown.markdownPreview === markdownPreview &&
				this.shown.path === path &&
				this.shown.tabId === tabId
					? this.shown
					: { hold, markdownPreview, path, tabId };
		}
		if (shown === this.shown) return;
		if (shown?.tabId !== this.shown?.tabId) this.arrived = shown?.tabId ?? null;
		this.shown = shown;
		this.notify();
		this.followMarkdown();
	}

	/**
	 * Moves the unlocked Markdown preview to the active tab's file once its text shows as Markdown in
	 * the text editor, once for each time the tab becomes active, as VS Code's follows the active
	 * editor.
	 */
	private followMarkdown(): void {
		const { arrived } = this;
		if (arrived === null || this.textDocument(arrived)?.getState().kind === 'loading') return;
		this.arrived = null;
		const { tabs } = this.store.state.getState().tabs;
		const input = tabs.find((tab) => tab.id === arrived)?.input;
		const preview = tabs.find(
			(tab): tab is FileTab & { readonly input: FileTabMarkdownPreviewInput } =>
				tab.input.kind === 'markdown-preview' && !tab.input.locked,
		);
		if (input?.kind !== 'file' || preview === undefined) return;
		if (preview.input.resource.key === input.resource.key) return;
		if (!this.isMarkdownEditor(arrived)) return;
		this.store.dispatch({
			id: preview.id,
			input: { ...preview.input, resource: input.resource },
			type: 'markdown-preview-changed',
		});
	}

	/**
	 * The document a tab holds of its file or new file, opened the first time it is asked for with the
	 * edits that came back with the tab; null for one that shows no file it can write.
	 */
	private hold(
		documents: CodeEditorOverlayDocuments,
		{ id, input }: FileTab,
	): CodeEditorOverlayHold | null {
		let held = this.holds.get(id);
		if (
			held !== undefined &&
			input.kind === 'markdown-preview' &&
			held.viewStateKey !== input.resource.key
		) {
			// The preview moved to another file in its place.
			const left = this.takeHold(id);
			setTimeout(() => left?.release(), 0);
			held = undefined;
		}
		const file = fileTabFile(input);
		const search = this.searchEditor(id);
		let hold: CodeEditorOverlayHold;
		if (held !== undefined) hold = held;
		else if (input.kind === 'markdown-preview')
			hold = this.open(documents, id, input.resource, { text: true });
		else if (input.kind === 'untitled') hold = documents.openUntitled(input.name);
		else if (input.kind === 'search-editor')
			hold = documents.openUntitled(`Search-${input.number}.code-search`, search?.codec);
		else if (file === null) return null;
		else if (input.kind === 'search-file')
			hold = this.open(documents, id, file.resource, { codec: search?.codec, text: true });
		else if (input.kind === 'file') hold = this.open(documents, id, file.resource);
		else hold = documents.open(file.resource, { source: 'diff', text: true });
		this.holds.set(id, hold);
		const edits = this.edits.get(id);
		this.edits.delete(id);
		if (hold.kind !== 'text') return hold;
		const { document } = hold;
		if (held === undefined && search !== null) {
			search.attach({
				document,
				mark: (ranges) => documents.markMatches(document, ranges),
				marked: () => documents.markedMatches(document),
				searched: (searched) => {
					this.store.dispatch({ id, search: searched, type: 'search-changed' });
				},
			});
		}
		if (edits !== undefined) {
			if (edits.viewState !== null) hold.viewStates.set(hold.viewStateKey, edits.viewState);
			document.restore(edits.text);
		}
		// A Markdown preview's edits are its file's, as VS Code's preview is no editor of them.
		if (held === undefined && input.kind !== 'markdown-preview') {
			// A moved file's text goes to its own tab, not to its search editor's results.
			const key = search === null ? file?.resource.key : undefined;
			this.watch(id, key ?? id, document);
		}
		return hold;
	}

	/** A tab's search editor, if it has one, goes on in the tab that took its place. */
	private moveSearchEditor(from: string, to: string): void {
		const editor = this.searchEditors.get(from);
		if (editor === undefined) return;
		this.searchEditors.delete(from);
		this.searchEditors.set(to, editor);
	}

	/** Opens a file tab's document, as the gesture that opened the tab admits its file. */
	private open(
		documents: CodeEditorOverlayDocuments,
		tabId: string,
		resource: FileResource,
		{
			codec,
			text = this.asText.has(tabId),
		}: {
			readonly codec?: FileTabSearchEditor['codec'] | undefined;
			readonly text?: boolean | undefined;
		} = {},
	): CodeEditorOverlayHold {
		const restored = this.restored.delete(tabId);
		const { openings } = this.store;
		const granted = openings.takeGrant(tabId);
		return documents.open(resource, {
			codec,
			encoding: openings.takeEncoding(tabId) ?? undefined,
			source: restored ? 'restored' : (granted ?? 'tree'),
			text,
		});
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
					const range = model.getFullModelRange();
					model.pushStackElement();
					model.pushEditOperations([], [{ range, text: text.text }], () => null);
					model.pushStackElement();
				} else {
					// A file that cannot be read where it went keeps its edits all the same.
					document.restore(text);
				}
				state = document.getState();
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
			this.followMarkdown();
		};
		this.unwatch.set(tabId, document.subscribe(report));
		report();
	}

	private notify(): void {
		for (const listener of this.listeners) listener();
	}
}
