import {
	codedViewStateKey,
	codeEditorViewPosition,
	showAtCodeEditorViewPosition,
	type CodeEditorHeldText,
	type CodeEditorOverlayDocuments,
	type CodeEditorOverlayHold,
	type CodeEditorViewPosition,
} from '../../code-editor';
import type { ChangedFilesLeft } from '../../changed-files';
import {
	NO_FILE_TERMINAL,
	type FileGrantSource,
	type FilePathRules,
	type FileResource,
	type FileSessionRegistry,
} from '../../file-session';
import { isMarkdownPath, MARKDOWN_LANGUAGE_ID } from '../../markdown-preview';
import {
	filePreviewOf,
	isFileTextPreview,
	type FileTextPreview,
	type FileView,
} from '../file-previews';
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
	UNTITLED_FILE_LINE_LENGTH,
	untitledFileWords,
	type FileTab,
	type FileTabChosenEditor,
	type FileTabMove,
} from '../model';
import type { FileOverlayStore } from './FileOverlayRegistry';
import type { FileTabEditor } from './FileTabOpenings';
import { FileTabEditsSchema, type FileTabEdits } from './file-tab-edits';
import { keepFileTabPages, type FileTabPage } from './keepFileTabPages';
import type { FileTabSearchEditor, FileTabSearchEditorFactory } from './file-tab-search-editor';
import type { FileTabTextDocument } from './file-tab-text-document';

/** The model of a text document's text. */
type FileTabTextModel = Extract<
	ReturnType<FileTabTextDocument['getState']>,
	{ readonly kind: 'text' }
>['model'];

/** Holds the file session of one set of documents. */
type FileTabSessionLease = () => ReturnType<FileSessionRegistry['hold']>;

/** The file sessions of one Workspace: its own, and those of its terminals, by their Presentations. */
interface FileTabSessions {
	/** Whether the Session still has a terminal. */
	readonly has: (terminal: string) => boolean;
	/** Holds the session of the Workspace's files, or with `terminal` of that terminal's. */
	readonly hold: (terminal: string | null) => ReturnType<FileSessionRegistry['hold']>;
	/** Calls `listener` each time a terminal may have come or gone; the returned call stops. */
	readonly subscribe: (listener: () => void) => () => void;
}

/** The documents of the tabs' files on one machine. */
interface FileTabMachineFiles {
	readonly documents: CodeEditorOverlayDocuments;
	/** Whether no terminal there that a tab names is left, so that nothing reads the files. */
	gone: boolean;
	/** The terminal they are read and saved through; null on the Workspace's machine. */
	terminal: string | null;
}

/** The active tab's file, its own or a change's right side, and the document the tab holds. */
export interface FileTabShown {
	readonly hold: CodeEditorOverlayHold;
	/** The file's path, as the Workspace's file session names it. */
	readonly path: string;
	/** The preview that shows in place of the file's text; null while its text shows, or no text. */
	readonly preview: FileTextPreview | null;
	readonly tabId: string;
}

/** What a tab that a Panel of this window shows holds and reads. */
interface FileTabView {
	readonly documents: CodeEditorOverlayDocuments | null;
	readonly scope: CodeEditorOverlayDocuments | null;
	readonly shown: FileTabShown | null;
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

/** The preview a tab's file opens in by its name; null for a new file, a change and any other file. */
function namedPreview({ input }: FileTab): ReturnType<typeof filePreviewOf> {
	return input.kind === 'file' ? filePreviewOf(input.resource.path) : null;
}

/** What a tab shows its file or new file in: what was chosen for it, or what the file's name opens in. */
function shownEditor(tab: FileTab): FileTabEditor {
	return tab.editor ?? namedPreview(tab) ?? 'text-editor';
}

/** The preview a tab shows of its text; null while it shows the text itself, or holds none. */
function shownTextPreview(tab: FileTab): FileTextPreview | null {
	if (tab.input.kind === 'markdown-preview') return 'markdown-preview';
	const editor = shownEditor(tab);
	return isFileTextPreview(editor) ? editor : null;
}

/**
 * What to choose for a tab whose file goes on at `path`: the text the person reads or edits stays text
 * under a name that opens in a preview, and a chosen Markdown preview stays one of Markdown.
 */
function chosenAt(tab: FileTab, path: string): FileTabChosenEditor | null {
	if (tab.editor === 'markdown-preview' && isMarkdownPath(path)) return tab.editor;
	return shownEditor(tab) === 'text-editor' && filePreviewOf(path) !== null ? 'text-editor' : null;
}

/** What a tab's document holds for an editor. */
function heldKind(editor: FileTabEditor): CodeEditorOverlayHold['kind'] {
	switch (editor) {
		case 'html-preview':
		case 'markdown-preview':
		case 'text-editor':
			return 'text';
		case 'image-preview':
			return 'image';
		case 'pdf-preview':
		case 'video-preview':
			return 'media';
	}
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
		case 'git-graph':
		case 'git-output':
		case 'search-editor':
		case 'untitled':
			return null;
	}
}

/**
 * Whether a tab shows a file's own text, or a diff with it on the right, which its edits belong to: the
 * file of `key` on `machine`, where that is not the Workspace's.
 */
function showsText({ input, machine }: FileTab, key: string, on: string | undefined): boolean {
	return input.kind !== 'search-file' && machine === on && fileTabFile(input)?.resource.key === key;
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
 * A file's text belongs to its machine, not to the terminal its tab was opened through: on the
 * Workspace's machine the Workspace's own session reads and saves it, on another one a terminal there.
 * Only what needs that terminal's own scope, as versions in Git, goes through it while it is open.
 */
export class FileTabContents {
	/** The tab that was active last. */
	private activeId: string | null = null;
	/** The tab that became active last, until its text has loaded and the preview has followed it. */
	private arrived: string | null = null;
	/**
	 * The unsaved text of files moved from within Orchbee, by the id of the moved file's own tab, which
	 * that tab's new document takes as an edit once it loads.
	 */
	private readonly carried = new Map<string, CodeEditorHeldText>();
	/** Makes the documents of one session's files, from the time the code editor has loaded. */
	private create: ((lease: FileTabSessionLease) => CodeEditorOverlayDocuments) | null = null;
	private disposed = false;
	/** The unsaved edits that came back with a tab, by its id, until its document takes them. */
	private readonly edits = new Map<string, FileTabEdits>();
	/**
	 * The documents of the tabs' files, by their machine, the empty key for the Workspace's, each
	 * holding its session while it has any open.
	 */
	private readonly files = new Map<string, FileTabMachineFiles>();
	/** Where the list of files beside each tab's diffs was left. */
	private readonly fileLists = new Map<string, ChangedFilesLeft>();
	/** A retarget is moving tabs, whose documents are followed once it is through. */
	private retargeting = false;
	private readonly holds = new Map<string, CodeEditorOverlayHold>();
	/** By tab: the documents its hold came from, which a preview or Git's output that moves leaves. */
	private readonly heldFrom = new Map<string, CodeEditorOverlayDocuments>();
	/** By tab: the text on the left of its diff. */
	private readonly lefts = new Map<string, FileTabLeft>();
	private readonly listeners = new Set<() => void>();
	/** Where each tab's Markdown preview was left. */
	private readonly markdownPlaces = new Map<string, FileTabMarkdownPlace>();
	private pages: readonly FileTabPage[] = [];
	/** Opens of a list of changes that has been scrolled to the change they name. */
	private readonly revealed = new WeakSet<FileTabChangeList>();
	/** The documents of what only an open terminal's own scope serves, by the terminal. */
	private readonly scopes = new Map<string, CodeEditorOverlayDocuments>();
	private readonly searchEditorOf: FileTabSearchEditorFactory;
	/** Each open search editor, by its tab's id. */
	private readonly searchEditors = new Map<string, FileTabSearchEditor>();
	private readonly sessions: FileTabSessions;
	private shown: FileTabShown | null = null;
	/** The documents of the active tab's files, or of the Workspace's own without one. */
	private shownDocuments: CodeEditorOverlayDocuments | null = null;
	/** What `getScope` gives. */
	private shownScope: CodeEditorOverlayDocuments | null = null;
	/** Each terminal the tabs go through and whether the Session had it, as last published. */
	private terminals = '';
	/**
	 * The tabs that Panels of this window show besides the active one, which hold their documents
	 * and show them as the active tab does; null where the overlay shows the active tab alone.
	 */
	private visible: ReadonlySet<string> | null = null;
	/**
	 * By visible tab: what it shows of a file it can write, kept while that stays the same, and the
	 * documents it reads, also where it shows no such file, as a change between two versions.
	 */
	private readonly views = new Map<string, FileTabView>();
	private unfollow: (() => void) | null = null;
	/** By tab: stops reporting its text document's unsaved edits on it. */
	private readonly unwatch = new Map<string, () => void>();
	public readonly store: FileOverlayStore;

	public constructor(
		store: FileOverlayStore,
		sessions: FileTabSessions,
		searchEditorOf: FileTabSearchEditorFactory,
	) {
		this.searchEditorOf = searchEditorOf;
		this.sessions = sessions;
		this.store = store;
	}

	/**
	 * What the active tab shows of a file it can write; null without tabs, until the documents are
	 * attached, and while the active tab shows none, as a multi-diff or a version of a file.
	 */
	public readonly getShown = (): FileTabShown | null => this.shown;

	/**
	 * The documents of the active tab's files, or of the Workspace's own without one, once the code
	 * editor has loaded and they are attached.
	 */
	public readonly getDocuments = (): CodeEditorOverlayDocuments | null => this.shownDocuments;

	/**
	 * The documents of what only the own scope of the active tab's terminal serves: versions in Git
	 * and the images of a Markdown text. Once the terminal has closed, and for a tab without one, they
	 * are those `getDocuments` gives.
	 */
	public readonly getScope = (): CodeEditorOverlayDocuments | null => this.shownScope;

	/**
	 * What a tab that a Panel of this window shows holds of a file it can write, as `getShown` gives
	 * the active tab's; null until its documents are attached, and for a tab that is neither visible nor
	 * the active one.
	 */
	public readonly getViewShown = (tabId: string): FileTabShown | null =>
		this.viewOf(tabId)?.shown ?? null;

	/** The documents a visible tab reads, as `getDocuments` gives the active tab's. */
	public readonly getViewDocuments = (tabId: string): CodeEditorOverlayDocuments | null =>
		this.viewOf(tabId)?.documents ?? null;

	/** What a visible tab reads in its terminal's scope, as `getScope` gives the active tab's. */
	public readonly getViewScope = (tabId: string): CodeEditorOverlayDocuments | null =>
		this.viewOf(tabId)?.scope ?? null;

	/**
	 * What a visible tab shows and reads. A Panel says that its tab is visible only once it has shown
	 * it, and where a file takes another's place there, the active tab has what it shows by then: the
	 * content goes over to it, and keeps the keys, rather than leaving the Panel empty in between.
	 */
	private viewOf(tabId: string): FileTabView | undefined {
		const view = this.views.get(tabId);
		if (view !== undefined || tabId !== this.activeId) return view;
		return { documents: this.shownDocuments, scope: this.shownScope, shown: this.shown };
	}

	/**
	 * The documents of what only this terminal's own scope serves, as versions in Git, or for null the
	 * Workspace's; null once the terminal has closed, and until the code editor has loaded.
	 */
	public scopeOn(terminal: string | null): CodeEditorOverlayDocuments | null {
		if (terminal === null) return this.documentsOf(undefined);
		const { create } = this;
		if (create === null || !this.sessions.has(terminal)) return null;
		for (const files of this.files.values()) {
			if (files.terminal === terminal) return files.documents;
		}
		let scope = this.scopes.get(terminal);
		if (scope === undefined) {
			scope = create(() => this.sessions.hold(terminal));
			this.scopes.set(terminal, scope);
		}
		return scope;
	}

	/** Holds the documents of the tabs that Panels of this window show, and lets the others go. */
	public showVisible(tabIds: ReadonlySet<string>): void {
		const { visible } = this;
		const same = visible?.size === tabIds.size && [...tabIds].every((tabId) => visible.has(tabId));
		if (same) return;
		this.visible = tabIds;
		this.follow();
	}

	/** The HTML pages, PDF files and videos that tabs show, with those kept out of sight. */
	public readonly getPages = (): readonly FileTabPage[] => this.pages;

	/** The editor a tab shows its file in; null for a tab that shows no file, or a change of one. */
	public editorOf(tab: FileTab): FileTabEditor | 'search-editor' | null {
		if (tab.input.kind === 'search-file') return 'search-editor';
		return tab.input.kind === 'file' ? shownEditor(tab) : null;
	}

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	/**
	 * Gives the tabs their documents once the code editor has loaded, those of each session's files
	 * made the first time a tab needs them; later calls change nothing.
	 */
	public attach(create: (lease: FileTabSessionLease) => CodeEditorOverlayDocuments): void {
		if (this.create !== null || this.disposed) return;
		this.create = create;
		this.rehome();
		const positions = this.store.positions?.read();
		for (const tab of this.store.state.getState().tabs.tabs) {
			const key = tabViewStateKey(tab);
			const position = positions?.get(tab.id);
			const documents = key === null || position === undefined ? null : this.documentsOf(tab);
			if (key !== null && position !== undefined && documents !== null) {
				showAtCodeEditorViewPosition(documents, key, position);
			}
		}
		const unfollow = [
			this.sessions.subscribe(() => this.followSessions()),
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

	/** Where the list of files beside a tab's diffs was left; null before it was. */
	public fileList(tabId: string): ChangedFilesLeft | null {
		return this.fileLists.get(tabId) ?? null;
	}

	/** Keeps where the list of files beside a tab's diffs is while the tab stays open. */
	public keepFileList(tabId: string, left: ChangedFilesLeft): void {
		if (this.tab(tabId) !== undefined) this.fileLists.set(tabId, left);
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
	 * Shows a tab's file as its preview or as its code, in the tab's place and with its unsaved edits,
	 * which keep an image from that place. A text without a preview of its own shows as Markdown.
	 */
	public showView(tabId: string, view: FileView): void {
		const tab = this.tab(tabId);
		if (this.disposed || tab === undefined) return;
		if ((shownEditor(tab) === 'text-editor') === (view === 'code')) return;
		const preview = namedPreview(tab) ?? 'markdown-preview';
		this.chooseEditor(tabId, view === 'code' ? 'text-editor' : preview);
		this.follow();
	}

	/** The person switched a tab to the other view, in which the next file of its kind opens. */
	public switchView(tabId: string, view: FileView): void {
		const input = this.tab(tabId)?.input;
		this.showView(tabId, view);
		if (input?.kind === 'file') this.store.views.switched(input.resource.path, view);
	}

	private tab(tabId: string): FileTab | undefined {
		return this.store.state.getState().tabs.tabs.find(({ id }) => id === tabId);
	}

	/** Whether a tab shows its text's preview in its place. */
	private showsTextPreview(tabId: string): boolean {
		const tab = this.tab(tabId);
		return tab !== undefined && shownTextPreview(tab) !== null;
	}

	/** Whether a tab shows Markdown text in the text editor. */
	private isMarkdownEditor(tabId: string): boolean {
		if (this.showsTextPreview(tabId)) return false;
		const state = this.textDocument(tabId)?.getState();
		return state?.kind === 'text' && state.model.getLanguageId() === MARKDOWN_LANGUAGE_ID;
	}

	/**
	 * The terminal whose files a tab shows, by its Presentation; null for the Workspace's own and for a
	 * tab no longer open.
	 */
	public terminalOf(tabId: string): string | null {
		return this.tab(tabId)?.terminal ?? null;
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
	 * The text document that open tabs hold of the file of `key` on `machine`, where that is not the
	 * Workspace's, whichever tab it is; null while none holds it. A search editor's holds its results,
	 * not the file's text.
	 */
	public fileDocument(key: string, machine: string | undefined): FileTabTextDocument | null {
		for (const tab of this.store.state.getState().tabs.tabs) {
			const { id, input } = tab;
			const document = showsText(tab, key, machine) ? this.textDocument(id) : null;
			if (document !== null) return document;
			if (tab.machine !== machine || input.kind !== 'change' || input.left?.kind !== 'file') {
				continue;
			}
			const left = input.left.resource.key === key ? this.leftDocument(id) : null;
			if (left !== null) return left;
		}
		return null;
	}

	/** The machine a tab's files are on where that is not the Workspace's; none for a tab not open. */
	public machineOf(tabId: string): string | undefined {
		return this.tab(tabId)?.machine;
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
	 * The files moved on `machine`, where that is not the Workspace's, and only its tabs follow.
	 */
	public retarget(
		moves: readonly FileTabMove[],
		rules: FilePathRules,
		machine: string | undefined,
	): void {
		if (this.disposed) return;
		const tabs = this.store.state.getState().tabs.tabs.filter((tab) => tab.machine === machine);
		this.moveTabs(fileTabMoves(tabs, moves, rules), fileChangesMoved(tabs, moves, rules), machine);
	}

	/**
	 * Moves tabs to the files another Client moved the contents they show to, as a move from within
	 * Orchbee moves them: each with its unsaved edits and where its text was left.
	 */
	public retargetTabs(
		retargeted: readonly {
			readonly id: string;
			readonly input: FileTabFileInput | FileTabSearchFileInput;
		}[],
		machine: string | undefined,
	): void {
		if (this.disposed) return;
		this.moveTabs(retargeted, [], machine);
	}

	private moveTabs(
		retargeted: ReturnType<typeof fileTabMoves>,
		changes: ReturnType<typeof fileChangesMoved>,
		machine: string | undefined,
	): void {
		if (retargeted.length === 0 && changes.length === 0) return;
		const { tabs } = this.store.state.getState().tabs;
		// A rename that changes only case keeps the tab, whose document stays with it.
		const moved = retargeted.filter(({ id, input }) => fileTabId(input, machine) !== id);
		const texts = new Map<string, CodeEditorHeldText>();
		const searches = new Map<string, FileTabEdits>();
		for (const { id, input } of moved) {
			if (input.kind === 'search-file') {
				const edits = this.heldEdits(id);
				if (edits !== null) searches.set(id, edits);
				continue;
			}
			const text = this.textDocument(id)?.held() ?? null;
			if (text !== null) texts.set(fileTabId(input, machine), text);
		}
		// The old documents go only once the moved tabs know what they carry.
		this.retargeting = true;
		try {
			this.store.dispatch({ moves: retargeted, type: 'tabs-retargeted' });
			for (const { id, input } of moved) {
				const tab = tabs.find((each) => each.id === id);
				if (tab === undefined) continue;
				this.store.dispatch({
					editor: chosenAt(tab, input.resource.path),
					id: fileTabId(input, machine),
					type: 'editor-chosen',
				});
			}
		} finally {
			this.retargeting = false;
		}
		// A tab whose new place another tab took stays where it was, with its own document.
		const open = new Set(this.store.state.getState().tabs.tabs.map((tab) => tab.id));
		for (const { id, input } of moved) {
			const movedId = fileTabId(input, machine);
			if (open.has(id) || !open.has(movedId)) continue;
			if (input.kind === 'search-file') {
				const edits = searches.get(id);
				if (edits !== undefined) this.edits.set(movedId, { ...edits, input });
				this.moveSearchEditor(id, movedId);
				continue;
			}
			const text = texts.get(movedId);
			if (text !== undefined) this.carried.set(movedId, text);
			const left = this.holds.get(id);
			if (left?.kind === 'text') left.viewStates.follow(input.resource.key, left.viewStateKey);
		}
		const closing = changes.map(({ tab }) => tab);
		for (const { file, tab } of changes) {
			if (file === null) {
				this.keepEdits([tab], closing);
				continue;
			}
			const id = fileTabId(file, machine);
			const text = this.textDocument(tab.id)?.held() ?? null;
			const row = this.store.state.getState().tabs.tabs;
			if (text === null || row.some((each) => each.id === id)) continue;
			this.carried.set(id, text);
			const index = row.findIndex((each) => each.id === tab.id) + 1;
			this.store.dispatch({
				active: false,
				editor: 'text-editor',
				index,
				input: file,
				machine,
				sticky: false,
				terminal: tab.terminal,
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
		const { tabs } = this.store.state.getState().tabs;
		const beside = tabs.find((tab) => tab.id === tabId);
		const machine = beside?.machine;
		const holds = (tab: FileTab): boolean =>
			!gone.has(tab.id) &&
			showsText(tab, file.resource.key, machine) &&
			this.textDocument(tab.id) !== null;
		if (this.create === null || tabs.some(holds)) return;
		const id = fileTabId(file, machine);
		this.takeHold(id)?.release();
		this.store.dispatch({
			active: false,
			editor: 'text-editor',
			index: tabs.findIndex((tab) => tab.id === tabId) + 1,
			input: file,
			machine,
			sticky: false,
			terminal: beside?.terminal,
			type: 'tab-restored',
		});
		const opened = this.store.state.getState().tabs.tabs.find((tab) => tab.id === id);
		if (opened !== undefined) this.hold(opened);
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
		// The tab's session wrote the file, on the tab's machine.
		const { machine, terminal } = tab;
		const id = fileTabId(input, machine);
		const open = tabs.some((each) => each.id === id);
		if (!open) openings.noteSavedAs(input, machine, encoding);
		const editor = chosenAt(tab, resource.path);
		const held = this.holds.get(tabId);
		if (held?.kind === 'text' && searched === search) {
			const viewStateKey = search ? codedViewStateKey(resource.key) : resource.key;
			held.viewStates.follow(viewStateKey, held.viewStateKey);
		}
		if ((searched || tab.input.kind === 'file' || tab.input.kind === 'untitled') && !open) {
			this.moveSearchEditor(tabId, id);
			this.store.dispatch({ editor, id: tabId, type: 'editor-chosen' });
			this.store.dispatch({ moves: [{ id: tabId, input }], type: 'tabs-retargeted' });
			// The new file holds no unsaved edits, whether or not its tab shows yet.
			this.store.dispatch({ id, type: 'unsaved-changed', unsaved: false });
		} else {
			// What the saved tab's text was saved as holds its edits, so its close drops them.
			const saved = tab.input.kind === 'change' ? tab.input.right : null;
			const ids = saved?.kind === 'untitled' ? [tabId, fileTabId(saved, undefined)] : [tabId];
			if (!open && editor === 'text-editor') openings.note(input, machine, { editor });
			this.store.dispatch({ input, machine, preview: false, terminal, type: 'file-opened' });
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
	public revertClosed(tab: FileTab): void {
		const { input } = tab;
		const file = input.kind === 'search-file' ? null : fileTabFile(input);
		const documents = this.documentsOf(tab);
		if (documents === null || file === null) return;
		const hold = documents.open(file.resource, { source: 'restored', text: true });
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
		const shown = tabs[index];
		const hold = this.holds.get(tabId);
		if (shown === undefined || hold?.kind !== 'text' || hold.document.wasLetGo) return null;
		const input = heldInput(shown.input);
		if (input === null) return null;
		// A change's edits are its file's, which the file's own tab holds or brings back beside it.
		const own = input === shown.input;
		const { machine } = shown;
		const id = fileTabId(input, machine);
		if (!own && tabs.some((tab) => tab.id === id)) return null;
		// A moved file's new document has yet to take the edits it carries.
		const carried = input.kind === 'file' ? this.carried.get(id) : undefined;
		const text = carried ?? hold.document.held();
		if (text === null) return null;
		return {
			active: own && tabId === activeId,
			asText: !own || shown.editor === 'text-editor',
			index: own ? index : index + 1,
			input,
			machine,
			sticky: own && index < stickyCount,
			terminal: shown.terminal,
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
		const { active, index, input, machine, sticky, terminal } = edits;
		const id = fileTabId(input, machine);
		const open = this.store.state.getState().tabs.tabs.find((tab) => tab.id === id);
		this.edits.set(id, edits);
		const editor = edits.asText ? 'text-editor' : undefined;
		if (editor !== undefined && open?.editor === undefined) this.takeHold(id)?.release();
		this.store.dispatch({
			active,
			editor,
			index,
			input,
			machine,
			sticky,
			terminal,
			type: 'tab-restored',
		});
		this.follow();
	}

	/** Keeps where the tabs are on this device, for the next run to show them there. */
	public keepPositions(): void {
		const { positions } = this.store;
		if (this.create === null || positions === null) return;
		const kept = new Map<string, CodeEditorViewPosition>();
		for (const tab of this.store.state.getState().tabs.tabs) {
			const key = tabViewStateKey(tab);
			const documents = this.files.get(tab.machine ?? '')?.documents;
			const position =
				key === null || documents === undefined ? null : codeEditorViewPosition(documents, key);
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
		this.heldFrom.clear();
		for (const { documents } of this.files.values()) documents.dispose();
		this.files.clear();
		for (const documents of this.scopes.values()) documents.dispose();
		this.scopes.clear();
		this.create = null;
		this.pages = [];
		this.shown = null;
		this.shownDocuments = null;
		this.shownScope = null;
		this.views.clear();
		this.notify();
		this.listeners.clear();
	}

	/** Lets go of the documents of tabs that left the row, and holds the active tab's. */
	private follow(): void {
		if (this.create === null || this.retargeting) return;
		this.rehome();
		this.moveFiles();
		// Each choice is a change of the tabs, which are followed as it is made.
		for (const { id } of this.store.state.getState().tabs.tabs) {
			const editor = this.store.openings.takeEditor(id);
			if (editor !== null) this.chooseEditor(id, editor);
		}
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
		for (const tabIds of [this.edits, this.fileLists, this.markdownPlaces]) {
			for (const tabId of tabIds.keys()) if (!open.has(tabId)) tabIds.delete(tabId);
		}
		// A tab with unsaved edits its document has yet to take holds it at once, as does one whose
		// conflicts its open resolves.
		for (const tab of tabs.tabs) {
			const moved = tab.input.kind === 'file' && this.carried.has(tab.id);
			const side = this.store.openings.takeConflicts(tab.id);
			if (!moved && side === null && !this.edits.has(tab.id)) continue;
			const hold = this.hold(tab);
			if (side !== null && hold?.kind === 'text') {
				this.documentsOf(tab)?.acceptConflicts(hold.document, side);
			}
		}
		const active = tabs.tabs.find((tab) => tab.id === tabs.activeId);
		let shown: FileTabShown | null = null;
		const hold = active === undefined ? null : this.hold(active);
		if (active !== undefined && hold !== null) {
			// A rename that changes only case keeps the document under the new spelling.
			const path = fileTabPath(active.input);
			const tabId = active.id;
			const preview = shownTextPreview(active);
			shown =
				this.shown?.hold === hold &&
				this.shown.path === path &&
				this.shown.preview === preview &&
				this.shown.tabId === tabId
					? this.shown
					: { hold, path, preview, tabId };
		}
		const shownDocuments = this.documentsOf(active);
		const shownScope = this.scopeOf(active);
		const viewsChanged = this.followVisible(tabs.tabs);
		const showing =
			this.visible === null && active !== undefined
				? new Map([[active.id, { scope: shownScope, shown }]])
				: this.views;
		const pages = keepFileTabPages(this.pages, tabs.tabs, showing, this.holds);
		const changed = viewsChanged || pages !== this.pages;
		this.pages = pages;
		const moved = shownDocuments !== this.shownDocuments || shownScope !== this.shownScope;
		this.shownDocuments = shownDocuments;
		this.shownScope = shownScope;
		if (shown === this.shown) {
			if (moved || changed) this.notify();
			return;
		}
		if (shown?.tabId !== this.shown?.tabId) this.arrived = shown?.tabId ?? null;
		this.shown = shown;
		this.notify();
		this.followMarkdown();
	}

	/**
	 * Holds the document of each tab a Panel of this window shows, as the active tab's, and forgets
	 * what the others showed; whether any visible tab now shows something else.
	 */
	private followVisible(tabs: readonly FileTab[]): boolean {
		let changed = false;
		for (const tabId of this.views.keys()) {
			if (this.visible?.has(tabId) === true && tabs.some((tab) => tab.id === tabId)) continue;
			this.views.delete(tabId);
			changed = true;
		}
		for (const tab of tabs) {
			if (this.visible?.has(tab.id) !== true) continue;
			const hold = this.hold(tab);
			const before = this.views.get(tab.id);
			const documents = this.documentsOf(tab);
			const scope = this.scopeOf(tab);
			let shown: FileTabShown | null = null;
			if (hold !== null) {
				const path = fileTabPath(tab.input);
				const preview = shownTextPreview(tab);
				const kept = before?.shown ?? null;
				shown =
					kept?.hold === hold && kept.path === path && kept.preview === preview
						? kept
						: { hold, path, preview, tabId: tab.id };
			}
			const stays = before?.documents === documents && before.scope === scope;
			if (stays && before.shown === shown) continue;
			this.views.set(tab.id, { documents, scope, shown });
			changed = true;
		}
		return changed;
	}

	/**
	 * Follows the terminals the tabs go through as the Session publishes a change, which the Panels'
	 * contents follow first: they may name another terminal on the machine of one that closed.
	 */
	private followSessions(): void {
		const { tabs } = this.store.state.getState().tabs;
		const named = new Set([...tabs, ...this.files.values()].map(({ terminal }) => terminal));
		const terminals = [...named]
			.map((terminal) => (terminal ? `${terminal} ${String(this.sessions.has(terminal))}` : ''))
			.join('\n');
		// A Session publishes far more often than a terminal comes or goes.
		if (terminals === this.terminals) return;
		this.terminals = terminals;
		setTimeout(() => this.follow(), 0);
	}

	/**
	 * Takes the tabs of a terminal the Session no longer has off it. Where their files are on the
	 * Workspace's machine, the Workspace's own session, which has read and saved their text all along,
	 * serves the rest from now on, as it does after a reload; on another machine another terminal there
	 * does, and without one they keep theirs, as no longer available.
	 */
	private rehome(): void {
		for (const terminal of this.scopes.keys()) {
			// The views let go of its documents as they take others.
			if (!this.sessions.has(terminal)) this.scopes.delete(terminal);
		}
		const moved = new Map<string | undefined, string[]>();
		for (const { id, machine, terminal } of this.store.state.getState().tabs.tabs) {
			if (terminal === undefined || this.sessions.has(terminal)) continue;
			const next = machine === undefined ? undefined : this.terminalOn(machine, terminal);
			if (next !== terminal) moved.set(next, [...(moved.get(next) ?? []), id]);
		}
		for (const [terminal, ids] of moved) {
			this.store.dispatch({ ids, terminal, type: 'tabs-rehomed' });
		}
	}

	/**
	 * Moves the files on each other machine to another terminal there once the one they went through
	 * has closed. Without one, text the file holds too gives way to the message that the file is no
	 * longer available here, while unsaved text stays, and is saved for as long as the window's
	 * connection lasts; a terminal opened there later serves the files again.
	 */
	private moveFiles(): void {
		for (const [machine, files] of this.files) {
			if (files.terminal === null) continue;
			const terminal = this.terminalOn(machine, files.terminal);
			const gone = !this.sessions.has(terminal);
			if (gone === files.gone && (gone || terminal === files.terminal)) continue;
			files.gone = gone;
			if (!gone) files.terminal = terminal;
			files.documents.move();
		}
	}

	/** `named` while the Session has it, or else another terminal on `machine` that a tab names. */
	private terminalOn(machine: string, named: string): string {
		const { tabs } = this.store.state.getState().tabs;
		const others = tabs.flatMap((tab) => (tab.machine === machine ? (tab.terminal ?? []) : []));
		return [named, ...others].find((terminal) => this.sessions.has(terminal)) ?? named;
	}

	/**
	 * The documents of a tab's files, by the machine that holds them, or of the Workspace's own for no
	 * tab; null until the code editor has loaded.
	 */
	private documentsOf(tab: FileTab | undefined): CodeEditorOverlayDocuments | null {
		const { create } = this;
		if (create === null) return null;
		if (tab?.input.kind === 'git-output' && tab.terminal !== undefined) {
			// Each session's Git writes an output of its own.
			const scope = this.scopeOn(tab.terminal);
			if (scope !== null) return scope;
		}
		const machine = tab?.machine ?? '';
		const made = this.files.get(machine);
		if (made !== undefined) return made.documents;
		// Without a terminal there the Workspace's own session would read the same path on its machine.
		const terminal =
			tab?.machine === undefined
				? null
				: this.terminalOn(tab.machine, tab.terminal ?? NO_FILE_TERMINAL);
		const files: FileTabMachineFiles = {
			documents: create(() => this.sessions.hold(files.terminal)),
			gone: terminal !== null && !this.sessions.has(terminal),
			terminal,
		};
		this.files.set(machine, files);
		return files.documents;
	}

	/** The documents of what only the own scope of a tab's terminal serves, as `getScope` says. */
	private scopeOf(tab: FileTab | undefined): CodeEditorOverlayDocuments | null {
		const documents = this.documentsOf(tab);
		const terminal = tab?.terminal;
		return terminal === undefined ? documents : (this.scopeOn(terminal) ?? documents);
	}

	/**
	 * Shows a tab's file in the editor its open chose, in the tab's place: a text editor and the previews
	 * of a text show the one text with its unsaved edits, which no other preview replaces. The preview
	 * that the file's name opens in is no choice to keep.
	 */
	private chooseEditor(tabId: string, editor: FileTabEditor): void {
		const tab = this.tab(tabId);
		if (tab === undefined) return;
		const kind = heldKind(editor);
		const hold = this.holds.get(tabId);
		if (kind !== 'text' && hold?.kind === 'text' && isUnsaved(hold.document)) return;
		if (hold !== undefined && hold.kind !== kind) {
			const left = this.takeHold(tabId);
			setTimeout(() => left?.release(), 0);
		}
		// The text editor that comes back is the active one again, which the preview follows.
		if (editor === 'text-editor' && shownTextPreview(tab) !== null) this.arrived = tabId;
		const chosen =
			editor === 'text-editor' ||
			(editor === 'markdown-preview' && namedPreview(tab) !== 'markdown-preview')
				? editor
				: null;
		this.store.dispatch({ editor: chosen, id: tabId, type: 'editor-chosen' });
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
		const source = tabs.find((tab) => tab.id === arrived);
		const input = source?.input;
		const preview = tabs.find(
			(tab): tab is FileTab & { readonly input: FileTabMarkdownPreviewInput } =>
				tab.input.kind === 'markdown-preview' && !tab.input.locked,
		);
		if (source === undefined || input?.kind !== 'file' || preview === undefined) return;
		if (
			preview.input.resource.key === input.resource.key &&
			preview.machine === source.machine &&
			preview.terminal === source.terminal
		) {
			return;
		}
		if (!this.isMarkdownEditor(arrived)) return;
		// The preview reads the file where its tab does.
		this.store.dispatch({
			from: arrived,
			id: preview.id,
			input: { ...preview.input, resource: input.resource },
			type: 'markdown-preview-changed',
		});
	}

	/**
	 * The document a tab holds of its file or new file, opened the first time it is asked for with the
	 * edits that came back with the tab; null for one that shows no file it can write.
	 */
	private hold(tab: FileTab): CodeEditorOverlayHold | null {
		const documents = this.documentsOf(tab);
		if (documents === null) return null;
		const { id, input } = tab;
		let held = this.holds.get(id);
		// A preview moves to another file in its place, or to one on another machine, and Git's output
		// to another session's.
		const replaced = input.kind === 'markdown-preview' && held?.viewStateKey !== input.resource.key;
		const elsewhere =
			(input.kind === 'markdown-preview' || input.kind === 'git-output') &&
			this.heldFrom.get(id) !== documents;
		if (held !== undefined && (replaced || elsewhere)) {
			const left = this.takeHold(id);
			setTimeout(() => left?.release(), 0);
			held = undefined;
		}
		const search = this.searchEditor(id);
		const hold = held ?? this.openShown(documents, tab, search?.codec);
		if (hold === null) return null;
		this.holds.set(id, hold);
		this.heldFrom.set(id, documents);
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
			const file = search === null ? fileTabFile(input) : null;
			this.watch(id, file === null ? id : fileTabId(file, tab.machine), document);
			if (input.kind === 'untitled') this.watchWords(id, document);
		}
		return hold;
	}

	/** Opens the document of a tab's file or new file, and of one on the left of its diff. */
	private openShown(
		documents: CodeEditorOverlayDocuments,
		{ editor, id, input }: FileTab,
		codec: FileTabSearchEditor['codec'] | undefined,
	): CodeEditorOverlayHold | null {
		switch (input.kind) {
			case 'change': {
				const source = this.grantSource(id);
				this.holdLeft(documents, id, input, source);
				const { right } = input;
				if (right.kind === 'untitled') return documents.openUntitled(right.name);
				return right.kind === 'file'
					? documents.open(right.resource, { source, text: true })
					: null;
			}
			case 'commit-message':
				return documents.open(input.resource, { source: 'restored', text: true });
			case 'file':
				return this.open(documents, id, input.resource, { text: editor !== undefined });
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
			case 'git-graph':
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
			text,
		}: {
			readonly codec?: FileTabSearchEditor['codec'] | undefined;
			readonly text: boolean;
		},
	): CodeEditorOverlayHold {
		return documents.open(resource, {
			codec,
			encoding: this.store.openings.takeEncoding(tabId) ?? undefined,
			source: this.grantSource(tabId),
			text,
		});
	}

	/**
	 * What admits the files of a tab's documents as the tab first opens them: the gesture that names
	 * one, or else the tab itself, as a restored one does. Its files may lie outside the folder of the
	 * session that reads them, as those of another terminal's File Bar do.
	 */
	private grantSource(tabId: string): FileGrantSource {
		return this.store.openings.takeGrant(tabId) ?? 'restored';
	}

	/** Takes a tab's document from it, for the caller to let go of; undefined while it holds none. */
	private takeHold(tabId: string): CodeEditorOverlayHold | undefined {
		this.unwatch.get(tabId)?.();
		this.unwatch.delete(tabId);
		const hold = this.holds.get(tabId);
		this.holds.delete(tabId);
		this.heldFrom.delete(tabId);
		return hold;
	}

	/**
	 * Shows on the tab whether its text document holds unsaved edits and its file is gone, once the
	 * document has taken any text its file carried from before a move, which `carried` names by the
	 * id of the file's own tab.
	 */
	private watch(tabId: string, carried: string, document: FileTabTextDocument): void {
		const report = (): void => {
			let state = document.getState();
			const text = this.carried.get(carried);
			if (text !== undefined) {
				// The tab shows the edits it carries until its document has loaded.
				if (state.kind === 'loading') return;
				this.carried.delete(carried);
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
