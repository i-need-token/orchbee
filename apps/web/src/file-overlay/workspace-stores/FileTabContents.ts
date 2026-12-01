import {
	codedViewStateKey,
	codeEditorViewPosition,
	imagePreviewMimeType,
	showAtCodeEditorViewPosition,
	type CodeEditorHeldText,
	type CodeEditorOverlayDocuments,
	type CodeEditorOverlayHold,
	type CodeEditorViewPosition,
} from '../../code-editor';
import type {
	FileGrantSource,
	FilePathRules,
	FileResource,
	FileSessionRegistry,
} from '../../file-session';
import { isMarkdownPath, MARKDOWN_LANGUAGE_ID } from '../../markdown-preview';
import type {
	FileTabChange,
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
	splitFileTabPath,
	UNTITLED_FILE_LINE_LENGTH,
	untitledFileWords,
	type FileTab,
	type FileTabMove,
} from '../model';
import type { FileOverlayStore } from './FileOverlayRegistry';
import type { FileTabEditor } from './FileTabOpenings';
import { FileTabEditsSchema, type FileTabEdits } from './file-tab-edits';
import type { FileTabSearchEditor, FileTabSearchEditorFactory } from './file-tab-search-editor';
import type { FileTabTextDocument } from './file-tab-text-document';

/** The model of a text document's text. */
type FileTabTextModel = Extract<
	ReturnType<FileTabTextDocument['getState']>,
	{ readonly kind: 'text' }
>['model'];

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

/** The document of the text on the left of a diff, and what ends the watch on its edits. */
interface FileTabLeft {
	readonly hold: CodeEditorOverlayHold;
	readonly stop: () => void;
}

/**
 * The tab whose unsaved edits outlive the overlay: a new file's, a search editor's, or the own tab of
 * the file a tab writes; null for a commit's message, which its commit does not outlive.
 */
function heldInput(input: FileTabInput): FileTabEdits['input'] | null {
	if (input.kind === 'untitled' || isSearchInput(input)) return input;
	return input.kind === 'commit-message' ? null : fileTabFile(input);
}

/** Whether a text document holds unsaved edits. */
function isUnsaved(document: FileTabTextDocument): boolean {
	const state = document.getState();
	return state.kind === 'text' && state.unsaved;
}

/** The key a tab's editors keep their view states under; null for a tab that no next run shows again. */
function tabViewStateKey({ id, input }: FileTab): string | null {
	switch (input.kind) {
		case 'change':
		case 'commit-diff':
		case 'multi-diff':
		case 'stash-diff':
			return id;
		case 'file':
		case 'markdown-preview':
			return input.resource.key;
		case 'search-file':
			return codedViewStateKey(input.resource.key);
		case 'commit-message':
		case 'git-output':
		case 'search-editor':
		case 'untitled':
			return null;
	}
}

/** Whether a tab shows a file's own text, or a diff with it on the right, which its edits belong to. */
function showsText({ input }: FileTab, key: string): boolean {
	return input.kind !== 'search-file' && fileTabFile(input)?.resource.key === key;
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
 * Source Control opened, or a comparison, holds its documents from its content, only while it shows,
 * except that its tab holds the files as they are in their folders and the new files on either side,
 * whose edits outlast the diff's showing. A new file's tab holds its document, which goes with the
 * last tab that shows it, and a commit message's holds its file's, which Git names while the commit
 * waits. Git's output holds its log, and a Markdown preview's tab the text of the file it previews,
 * the unlocked one moving to each Markdown file whose text editor becomes active. A search editor's
 * holds the text of its results, apart from any other document of its file, and the search editor
 * itself, which follows the tab as a file takes its place.
 * Each tab shows whether its text document holds unsaved edits, as VS Code's tab shows its dirty
 * model, and whether its file is gone from disk, as VS Code decorates an orphaned file's tab. A diff
 * shows its right side's; edits that no tab holds, to a file on a diff's left or in a list of changes,
 * open the file's own tab.
 * A tab that came back first shows where the device last kept that it was left.
 */
export class FileTabContents {
	/** The tab that was active last. */
	private activeId: string | null = null;
	/** Tabs that show their text's Markdown preview in its place, by Open as Preview or Open With. */
	private readonly asMarkdownPreview = new Set<string>();
	/**
	 * Tabs that show their file in the text editor whatever its name, by Open in Text Editor or Open
	 * With.
	 */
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
	/** By tab: the text on the left of its diff. */
	private readonly lefts = new Map<string, FileTabLeft>();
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

	/** The editor a tab shows its file in; null for a tab that shows no file, or a change of one. */
	public editorOf({ id, input }: FileTab): FileTabEditor | 'search-editor' | null {
		if (input.kind === 'search-file') return 'search-editor';
		if (input.kind !== 'file') return null;
		if (this.asMarkdownPreview.has(id)) return 'markdown-preview';
		return this.asText.has(id) || imagePreviewMimeType(input.resource.path) === undefined
			? 'text-editor'
			: 'image-preview';
	}

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	/** Gives the tabs their documents once the code editor has loaded; later calls change nothing. */
	public attach(create: (lease: FileTabSessionLease) => CodeEditorOverlayDocuments): void {
		if (this.documents !== null || this.disposed) return;
		const documents = create(this.lease);
		this.documents = documents;
		const positions = this.store.positions?.read();
		for (const tab of this.store.state.getState().tabs.tabs) {
			const key = tabViewStateKey(tab);
			const position = positions?.get(tab.id);
			if (key !== null && position !== undefined) {
				showAtCodeEditorViewPosition(documents, key, position);
			}
		}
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
	 * Follows the edits to a file that the list of changes in a tab shows, until the call returned: those
	 * that no tab holds open the file's own tab in the background, which asks to save them as it closes.
	 */
	public followListed(
		tabId: string,
		file: FileTabFileInput,
		document: FileTabTextDocument,
	): () => void {
		return this.watchEdits(document, () => this.openBeside(tabId, file, new Set()));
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
	 * The text document a tab holds of the file or new file on the left of its diff; null while it holds
	 * none.
	 */
	public leftDocument(tabId: string): FileTabTextDocument | null {
		const hold = this.lefts.get(tabId)?.hold;
		return hold?.kind === 'text' ? hold.document : null;
	}

	/**
	 * The text document that open tabs hold of a file, whichever tab it is; null while none holds it.
	 * A search editor's holds its results, not the file's text.
	 */
	public fileDocument(key: string): FileTabTextDocument | null {
		for (const tab of this.store.state.getState().tabs.tabs) {
			const { id, input } = tab;
			const document = showsText(tab, key) ? this.textDocument(id) : null;
			if (document !== null) return document;
			if (input.kind !== 'change' || input.left?.kind !== 'file') continue;
			const left = input.left.resource.key === key ? this.leftDocument(id) : null;
			if (left !== null) return left;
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
	 * unsaved. Edits that only a change holds which closes with a moved file go to their file's own
	 * tab, which opens beside the change, as VS Code opens an editor for a file that holds unsaved edits.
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
		const closing = changes.map(({ tab }) => tab);
		for (const { file, tab } of changes) {
			if (file === null) {
				this.keepEdits([tab], closing);
				continue;
			}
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
	 * Keeps the unsaved edits of diffs that close, among others that do, in their right sides' own tabs,
	 * which open beside them in the background, as VS Code opens an editor for a file that holds unsaved
	 * edits none shows. The right sides are those that stay as they are.
	 */
	public keepEdits(diffs: readonly FileTab[], closing: readonly FileTab[]): void {
		const gone = new Set(closing.map((tab) => tab.id));
		for (const { id, input } of diffs) {
			const file = input.kind === 'change' ? fileTabFile(input) : null;
			const document = this.textDocument(id);
			if (file !== null && document !== null && isUnsaved(document)) {
				this.openBeside(id, file, gone);
			}
		}
	}

	/**
	 * Puts the diff of the same sides the other way round in a diff's place, as VS Code's Swap Left and
	 * Right Side does. Unsaved edits on its right that no other tab holds open their file's own tab,
	 * which asks to save them in the diff's stead.
	 */
	public swapSides(tabId: string, swapped: FileTabChange): void {
		const tab = this.store.state.getState().tabs.tabs.find((each) => each.id === tabId);
		if (this.disposed || tab === undefined) return;
		this.keepEdits([tab], [tab]);
		this.store.dispatch({ id: tabId, input: swapped, type: 'diff-replaced' });
	}

	/**
	 * Holds the unsaved edits of a file's document in the file's own tab, which opens in the background
	 * beside another where it is not open, unless an open tab that stays holds them already.
	 */
	private openBeside(tabId: string, file: FileTabFileInput, gone: ReadonlySet<string>): void {
		const { documents } = this;
		const { tabs } = this.store.state.getState().tabs;
		const holds = (tab: FileTab): boolean =>
			!gone.has(tab.id) && showsText(tab, file.resource.key) && this.textDocument(tab.id) !== null;
		if (documents === null || tabs.some(holds)) return;
		const id = fileTabId(file);
		this.asText.add(id);
		this.takeHold(id)?.release();
		if (!tabs.some((tab) => tab.id === id)) {
			const index = tabs.findIndex((tab) => tab.id === tabId) + 1;
			this.store.dispatch({
				active: false,
				index,
				input: file,
				sticky: false,
				type: 'tab-restored',
			});
		}
		const opened = this.store.state.getState().tabs.tabs.find((tab) => tab.id === id);
		if (opened !== undefined) this.hold(documents, opened);
	}

	/**
	 * Shows the file a tab's text was saved as, or its image copied to, in the tab's place, pinned and
	 * where the text was left, as VS Code replaces the editor after Save As, a new file's tab and a search
	 * editor's among them, which shows the file in the same search editor; a text saved as a search
	 * editor's file shows in one. The backend admits that file as the Save As destination, and its text
	 * document reads it in the encoding it was written in; null for a copy, whose encoding nothing knows.
	 * A diff's tab, with the own tab of the new file it was of, or a tab whose place the file's own open
	 * tab would take, closes for that file's tab instead. Answers what shows the file; null for a tab that
	 * is gone.
	 */
	public savedAs(
		tabId: string,
		resource: FileResource,
		encoding: string | null,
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
			const saved = tab.input.kind === 'change' ? tab.input.right : null;
			const ids = saved?.kind === 'untitled' ? [tabId, fileTabId(saved)] : [tabId];
			this.store.dispatch({ input, preview: false, type: 'file-opened' });
			this.store.dispatch({ ids, type: 'tabs-discarded' });
		}
		this.store.dispatch({ id, type: 'tab-kept' });
		return input;
	}

	/**
	 * Takes a file's text again in place of the edits the person let go as its tab closed, before its
	 * document goes, as VS Code reverts an editor it closes without saving: Undo in the file's next
	 * editor brings them back. Asked as the tab closes, while its document is still held.
	 */
	public revertClosed({ input }: FileTab): void {
		const file = input.kind === 'search-file' ? null : fileTabFile(input);
		if (this.documents === null || file === null) return;
		const hold = this.documents.open(file.resource, { source: 'restored', text: true });
		if (hold.kind === 'text') void hold.document.revert().finally(() => hold.release());
		else hold.release();
	}

	/**
	 * Closes every tab that holds a document's edits without asking, as the person saved them elsewhere
	 * or gave them up; a close of them that waited for an answer ends.
	 */
	public discard(document: FileTabTextDocument): void {
		const ids = [...this.holds].flatMap(([id, hold]) =>
			hold.kind === 'text' && hold.document === document ? [id] : [],
		);
		this.store.dispatch({ decision: 'cancel', type: 'close-decided' });
		this.store.dispatch({ ids, type: 'tabs-discarded' });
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

	/**
	 * Takes unsaved edits of a file whose machine is gone, which `heldEdits` gave, as a new file's, in
	 * front; edits it cannot read bring nothing back.
	 */
	public restoreAsNew(held: unknown): void {
		const parsed = FileTabEditsSchema.safeParse(held);
		if (this.disposed || !parsed.success) return;
		const { tabs } = this.store.state.getState().tabs;
		const { input, text } = parsed.data;
		const { name } = splitFileTabPath(fileTabPath(input));
		const file = name === '' ? 'Search.code-search' : name;
		const untitled = (number: number) =>
			({ kind: 'untitled', name: number === 1 ? file : `${file}-${String(number)}` }) as const;
		let number = 1;
		while (tabs.some((tab) => tab.id === fileTabId(untitled(number)))) number += 1;
		const taken = untitled(number);
		this.restoreEdits({
			...parsed.data,
			active: true,
			index: tabs.length,
			input: taken,
			sticky: false,
			text: { ...text, deleted: false },
		});
		this.store.dispatch({ id: fileTabId(taken), type: 'tab-activated' });
	}

	/** Open in Text Editor: the tab shows its file in the text editor while it stays open. */
	public openAsText(tabId: string): void {
		if (this.disposed || this.asText.has(tabId)) return;
		this.asText.add(tabId);
		this.takeHold(tabId)?.release();
		this.follow();
	}

	/**
	 * Reopen as Image Preview: the tab shows its file in the image preview again, which unsaved text
	 * keeps from its place.
	 */
	public openAsImage(tabId: string): void {
		if (this.disposed) return;
		this.chooseEditor(tabId, 'image-preview');
		this.follow();
	}

	/** Keeps where the tabs are on this device, for the next run to show them there. */
	public keepPositions(): void {
		const { documents } = this;
		const { positions } = this.store;
		if (documents === null || positions === null) return;
		const kept = new Map<string, CodeEditorViewPosition>();
		for (const tab of this.store.state.getState().tabs.tabs) {
			const key = tabViewStateKey(tab);
			const position = key === null ? null : codeEditorViewPosition(documents, key);
			if (position !== null) kept.set(tab.id, position);
		}
		positions.keep(kept);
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
		for (const { stop } of this.lefts.values()) stop();
		this.lefts.clear();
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
		// The content still shows the tab left, where the person left it.
		if (tabs.activeId !== this.activeId) this.keepPositions();
		this.activeId = tabs.activeId;
		const open = new Set(tabs.tabs.map((tab) => tab.id));
		// A Map visits on past the entry its loop deletes. The content shows the next tab first, as an
		// editor whose text goes while it has the keys drops them on the page.
		for (const tabId of this.holds.keys()) {
			if (open.has(tabId)) continue;
			const left = this.takeHold(tabId);
			setTimeout(() => left?.release(), 0);
		}
		for (const [tabId, { hold, stop }] of this.lefts) {
			if (open.has(tabId)) continue;
			this.lefts.delete(tabId);
			stop();
			setTimeout(() => hold.release(), 0);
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
			const editor = this.store.openings.takeEditor(tab.id);
			if (editor !== null) this.chooseEditor(tab.id, editor);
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
	 * Shows a tab's file in the editor its open chose, in the tab's place: a text editor and a Markdown
	 * preview show the one text with its unsaved edits, which the image preview does not replace.
	 */
	private chooseEditor(tabId: string, editor: FileTabEditor): void {
		if (editor === 'markdown-preview') {
			this.asMarkdownPreview.add(tabId);
			return;
		}
		const hold = this.holds.get(tabId);
		if (editor === 'image-preview') {
			if (hold?.kind === 'text' && isUnsaved(hold.document)) return;
			this.asText.delete(tabId);
		} else {
			// The text editor that comes back is the active one again, which the preview follows.
			if (this.asMarkdownPreview.delete(tabId)) this.arrived = tabId;
			this.asText.add(tabId);
		}
		if (hold === undefined || hold.kind === (editor === 'image-preview' ? 'image' : 'text')) return;
		const left = this.takeHold(tabId);
		setTimeout(() => left?.release(), 0);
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
	private hold(documents: CodeEditorOverlayDocuments, tab: FileTab): CodeEditorOverlayHold | null {
		const { id, input } = tab;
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
		const search = this.searchEditor(id);
		const hold = held ?? this.openShown(documents, tab, search?.codec);
		if (hold === null) return null;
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
			const key = search === null ? fileTabFile(input)?.resource.key : undefined;
			this.watch(id, key ?? id, document);
			if (input.kind === 'untitled') this.watchWords(id, document);
		}
		return hold;
	}

	/** Opens the document of a tab's file or new file, and of one on the left of its diff. */
	private openShown(
		documents: CodeEditorOverlayDocuments,
		{ id, input }: FileTab,
		codec: FileTabSearchEditor['codec'] | undefined,
	): CodeEditorOverlayHold | null {
		switch (input.kind) {
			case 'change': {
				const source = this.grantSource(id, 'diff');
				this.holdLeft(documents, id, input, source);
				const { right } = input;
				if (right.kind === 'untitled') return documents.openUntitled(right.name);
				return right.kind === 'file'
					? documents.open(right.resource, { source, text: true })
					: null;
			}
			case 'commit-message':
				return documents.open(input.resource, { source: 'diff', text: true });
			case 'file':
				return this.open(documents, id, input.resource);
			case 'git-output':
				return documents.openGitOutput();
			case 'markdown-preview':
				return this.open(documents, id, input.resource, { text: true });
			case 'search-editor':
				return documents.openUntitled(`Search-${input.number}.code-search`, codec);
			case 'search-file':
				return this.open(documents, id, input.resource, { codec, text: true });
			case 'untitled':
				return documents.openUntitled(input.name);
			case 'commit-diff':
			case 'multi-diff':
			case 'stash-diff':
				return null;
		}
	}

	/**
	 * Holds the file or new file on the left of a diff from the first time the diff shows. Edits to a
	 * file there that no tab shows open its own tab, which asks to save them as it closes.
	 */
	private holdLeft(
		documents: CodeEditorOverlayDocuments,
		tabId: string,
		{ left }: FileTabChange,
		source: FileGrantSource,
	): void {
		if (this.lefts.has(tabId)) return;
		if (left?.kind === 'untitled') {
			// The new file's own tab holds its edits, and the diff goes with it.
			this.lefts.set(tabId, { hold: documents.openUntitled(left.name), stop: () => undefined });
		} else if (left?.kind === 'file') {
			const hold = documents.open(left.resource, { source, text: true });
			const stop =
				hold.kind === 'text'
					? this.watchEdits(hold.document, () => this.openBeside(tabId, left, new Set()))
					: () => undefined;
			this.lefts.set(tabId, { hold, stop });
		}
	}

	/** Calls `edited` each time a document without unsaved edits takes some, until the call returned. */
	private watchEdits(document: FileTabTextDocument, edited: () => void): () => void {
		let unsaved = isUnsaved(document);
		return document.subscribe(() => {
			const before = unsaved;
			unsaved = isUnsaved(document);
			if (unsaved && !before) edited();
		});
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
		return documents.open(resource, {
			codec,
			encoding: this.store.openings.takeEncoding(tabId) ?? undefined,
			source: this.grantSource(tabId, 'tree'),
			text,
		});
	}

	/** The gesture that admits the files of a tab's documents, as the tab first opens them. */
	private grantSource(tabId: string, otherwise: FileGrantSource): FileGrantSource {
		const restored = this.restored.delete(tabId);
		const granted = this.store.openings.takeGrant(tabId);
		return restored ? 'restored' : (granted ?? otherwise);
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

	/** Keeps the words of a new file's first line on its tab, which they name. */
	private watchWords(tabId: string, document: FileTabTextDocument): void {
		let model: FileTabTextModel | null = null;
		let edits: { readonly dispose: () => void } | null = null;
		const report = (shown: FileTabTextModel): void => {
			const line = shown.getValueInRange({
				endColumn: UNTITLED_FILE_LINE_LENGTH + 1,
				endLineNumber: 1,
				startColumn: 1,
				startLineNumber: 1,
			});
			const words = untitledFileWords(line);
			const tab = this.store.state.getState().tabs.tabs.find((each) => each.id === tabId);
			if (tab === undefined || tab.words === words) return;
			this.store.dispatch({ id: tabId, type: 'words-changed', words });
		};
		const follow = (): void => {
			const state = document.getState();
			const shown = state.kind === 'text' ? state.model : null;
			if (shown === model) return;
			model = shown;
			edits?.dispose();
			edits = shown?.onDidChangeContent(() => report(shown)) ?? null;
			if (shown !== null) report(shown);
		};
		const stop = document.subscribe(follow);
		const unwatch = this.unwatch.get(tabId);
		this.unwatch.set(tabId, () => {
			unwatch?.();
			stop();
			edits?.dispose();
		});
		follow();
	}

	private notify(): void {
		for (const listener of this.listeners) listener();
	}
}
