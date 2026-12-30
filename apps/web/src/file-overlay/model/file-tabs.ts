import type {
	FileChangeSide,
	FileTabChange,
	FileTabChangeList,
	FileTabFileInput,
	FileTabGitGraphInput,
	FileTabInput,
	FileTabMarkdownPreviewInput,
	FileTabRestorableInput,
	FileTabRestorableSide,
	FileTabSearch,
	FileTabSearchFileInput,
	FileTabSide,
	FileTabUntitledInput,
} from '../file-tab-inputs';

/** How many closed tabs Reopen Closed Editor remembers, as VS Code's history does. */
const MAXIMUM_CLOSED_TABS = 20;

/** An editor the person chose for a tab's file in place of the one its name opens in. */
export type FileTabChosenEditor = 'markdown-preview' | 'text-editor';

export interface FileTab {
	/**
	 * The Area of Tabs whose docked row holds it, as the overlay's host names the Area, where this
	 * window stood it as a view of its own, as a new file made from that row's menu: such a tab stays
	 * out of the overlay's own row and after its tabs, as one a Panel shows does, is neither sticky
	 * nor a preview, and only a close that names it takes it. No content names it until it is saved.
	 */
	readonly area?: string | undefined;
	/**
	 * Its file is gone from disk while its content keeps the text, as VS Code's orphaned file, which
	 * only its label shows.
	 */
	readonly deleted: boolean;
	/** The editor the person chose for its file; absent for the one the file's name opens in. */
	readonly editor?: FileTabChosenEditor | undefined;
	/**
	 * Its kind with its sides' keys and Git references, so a file's text and diff tabs coexist, after
	 * its machine where that names one: `fileTabId`.
	 */
	readonly id: string;
	readonly input: FileTabInput;
	/**
	 * The machine its files are on where that is not the Workspace's: the one that ran the terminal it
	 * opened them through, when it opened. Absent for the Workspace's machine.
	 */
	readonly machine?: string | undefined;
	/**
	 * Whether a Panel's file content shows it, where the Session holds the Workspace's files: such a
	 * tab follows the Panels' contents, stays out of the overlay's own row and after its tabs, and only
	 * a close that names it takes it. The overlay's row keeps the views this window alone holds.
	 */
	readonly panel?: true | undefined;
	/**
	 * The terminal it was opened through, by its Presentation, as the File Bar that opened it showed
	 * that terminal's files: they are on the machine that runs it. What needs the terminal's own scope,
	 * as versions in Git, goes through it, and on another machine than the Workspace's the files do too.
	 * Absent for the Workspace's own files. Once the terminal closed, another one on that machine takes
	 * its place, and on the Workspace's machine none.
	 */
	readonly terminal?: string | undefined;
	/** Whether its content holds edits not yet saved. */
	readonly unsaved: boolean;
	/** The words a new file's first line holds, which name its tab as VS Code's do; absent without any. */
	readonly words?: string | undefined;
}

/** A closed tab that Reopen Closed Editor brings back pinned, where it was if that still fits. */
export interface ClosedFileTab {
	readonly editor: FileTabChosenEditor | undefined;
	readonly id: string;
	readonly index: number;
	readonly input: FileTabInput;
	readonly machine: string | undefined;
	/** Whether a Panel's file content showed it, which its host opens as one again. */
	readonly panel: true | undefined;
	readonly sticky: boolean;
	readonly terminal: string | undefined;
}

/** A file content of the Workspace, as its tab reads it. */
export interface FileTabContentSync {
	/** The editor a new tab shows its file in; absent for the one the file's name opens in. */
	readonly editor?: FileTabChosenEditor | undefined;
	readonly input: FileTabInput;
	/** The machine of its files where that is not the Workspace's. */
	readonly machine: string | undefined;
	/** The terminal its files are read through, where the machine is not the Workspace's. */
	readonly terminal: string | undefined;
}

/** A close that waits for the person's save decision on the unsaved tabs among those it takes. */
interface PendingFileTabClose {
	/** Every tab the close takes, in closing order. */
	readonly ids: readonly string[];
	/** Asking for the decision, or saving after Save All. */
	readonly phase: 'deciding' | 'saving';
}

/**
 * One Workspace's file tabs, as VS Code's single editor group keeps them: sticky tabs form a prefix
 * of the row, at most one tab is a preview and it is never sticky, the active tab leads the recent
 * order, which holds every tab once, and the active tab is always selected, alone or with others.
 */
export interface FileTabs {
	readonly activeId: string | null;
	/** The selected tab that a range of them starts at; null for the active one. */
	readonly anchorId: string | null;
	/** Batches of tabs closed together, oldest first: at most 20 tabs in all and none open. */
	readonly closed: readonly (readonly ClosedFileTab[])[];
	readonly pendingClose: PendingFileTabClose | null;
	readonly previewId: string | null;
	/** Every tab's id from the most to the least recently active. */
	readonly recent: readonly string[];
	/** Every selected tab's id, left to right, which a command on one of them acts on together. */
	readonly selected: readonly string[];
	/** How many tabs at the start of the row are sticky. */
	readonly stickyCount: number;
	/** The row, left to right. */
	readonly tabs: readonly FileTab[];
}

export const EMPTY_FILE_TABS: FileTabs = {
	activeId: null,
	anchorId: null,
	closed: [],
	pendingClose: null,
	previewId: null,
	recent: [],
	selected: [],
	stickyCount: 0,
	tabs: [],
};

/** A tab, and the file it shows from now on. */
interface FileTabRetarget {
	readonly id: string;
	readonly input: FileTabFileInput | FileTabSearchFileInput;
}

/** Which tabs a close takes, as VS Code's close commands choose them. */
type FileTabCloseTarget =
	/**
	 * Close Editor from a key: the selected tabs that are not sticky, unless the active one is sticky,
	 * when the most recent non-sticky tab becomes active instead.
	 */
	| { readonly kind: 'active' }
	/** Closing the overlay, as Close All Editor Groups does: every tab, sticky ones too. */
	| { readonly kind: 'overlay' }
	/** Any other close: these tabs, sticky or not, a Panel's files among them. */
	| { readonly ids: readonly string[]; readonly kind: 'tabs' };

/** What a press on a tab makes of the tabs selected before it. */
export type FileTabSelection = 'extend' | 'keep' | 'toggle';

export type FileTabsEvent =
	/** The person's answer to the save question: Save All, Don't Save or Cancel. */
	| { readonly decision: 'cancel' | 'discard' | 'save'; readonly type: 'close-decided' }
	| { readonly target: FileTabCloseTarget; readonly type: 'close-requested' }
	/**
	 * Another diff takes a diff's place in the row, pinned, as VS Code replaces one whose sides change
	 * places. Another tab that shows the same closes.
	 */
	| { readonly id: string; readonly input: FileTabChange; readonly type: 'diff-replaced' }
	/** The person chose the editor that shows a tab's file, or with null the one its name opens in. */
	| {
			readonly editor: FileTabChosenEditor | null;
			readonly id: string;
			readonly type: 'editor-chosen';
	  }
	/** Saving after Save All finished; the tabs that failed to save stay open. */
	| { readonly failedIds: readonly string[]; readonly type: 'close-saved' }
	/**
	 * A file opens from any source: a single click opens a preview, everything else a pinned tab. A
	 * drop on the row puts its tab before the tab with the id `before`, or last for null.
	 */
	| {
			/**
			 * The Area whose row holds a new tab: its docked row, for a view of this window's own, and
			 * for a view that opens as a Panel's content the row at whose end its Tab stands. Absent
			 * for the overlay's own row, and for a content that opens where files open.
			 */
			readonly area?: string | undefined;
			readonly before?: string | null | undefined;
			/**
			 * The tab whose Panel the file stands right of, in its Tab, where both show in Panels; absent
			 * for a tab of its own.
			 */
			readonly beside?: string | undefined;
			/** The editor a new tab shows its file in; absent for the one the file's name opens in. */
			readonly editor?: FileTabChosenEditor | undefined;
			readonly input: FileTabInput;
			/** The machine of the file where that is not the Workspace's, which is part of its tab's id. */
			readonly machine?: string | undefined;
			readonly preview: boolean;
			/** The terminal whose files a new tab shows; absent for the Workspace's own. */
			readonly terminal?: string | undefined;
			readonly type: 'file-opened';
	  }
	/**
	 * A graph takes another repository of its machine, in its place and state, and from then on reads
	 * it through `terminal` where one is named. A tab whose new id another open tab has already stays
	 * as it was.
	 */
	| {
			readonly id: string;
			readonly input: FileTabGitGraphInput;
			readonly terminal?: string | undefined;
			readonly type: 'git-graph-changed';
	  }
	/**
	 * A Markdown preview takes another file, or locks to its own or unlocks, in its place and state.
	 * Another preview that shows the same closes, as VS Code's does.
	 */
	| {
			/**
			 * The open tab whose file it takes, from whose session and machine it reads it then; absent for
			 * a file of its own session.
			 */
			readonly from?: string | undefined;
			readonly id: string;
			readonly input: FileTabMarkdownPreviewInput;
			readonly type: 'markdown-preview-changed';
	  }
	| { readonly type: 'reopen-requested' }
	/** A search editor searches for something else, which its tab keeps. */
	| { readonly id: string; readonly search: FileTabSearch; readonly type: 'search-changed' }
	/** A tab shows, and is the only one selected. */
	| { readonly id: string; readonly type: 'tab-activated' }
	/** Keep Open, or a double-click, pins a preview tab. */
	| { readonly id: string; readonly type: 'tab-kept' }
	/**
	 * A tab of a Panel's file content is the preview, whose content the next file opened in preview
	 * takes; its host opens that one.
	 */
	| { readonly id: string; readonly type: 'tab-previewed' }
	/**
	 * A drag in the overlay's own row moves and pins a tab; crossing the sticky boundary changes its
	 * stickiness. A tab that a Panel shows stays where its Panel stands.
	 */
	| { readonly id: string; readonly index: number; readonly type: 'tab-moved' }
	/**
	 * A press on a tab, which shows it: `extend`, with Shift, selects every tab from the anchor to it;
	 * `toggle`, with Ctrl or Cmd, selects it with the others, or lets a selected one go, which shows the
	 * most recent other one if it was active; and `keep` leaves the others selected where it is one of
	 * them, as a press that may start a drag of them does.
	 */
	| {
			readonly id: string;
			readonly selection: FileTabSelection;
			readonly type: 'tab-selected';
	  }
	/**
	 * A tab whose unsaved edits outlived the overlay that showed it comes back in the place it had,
	 * unless it is open, and becomes active only if it was. It takes the editor where it has none.
	 */
	| {
			readonly active: boolean;
			readonly editor?: FileTabChosenEditor | undefined;
			readonly index: number;
			readonly input: Extract<
				FileTabInput,
				{ readonly kind: 'file' | 'search-editor' | 'search-file' | 'untitled' }
			>;
			readonly machine?: string | undefined;
			readonly sticky: boolean;
			readonly terminal?: string | undefined;
			readonly type: 'tab-restored';
	  }
	| { readonly id: string; readonly type: 'tab-stuck' }
	| { readonly id: string; readonly type: 'tab-unstuck' }
	/** The tab's file went missing from disk or came back. */
	| { readonly deleted: boolean; readonly id: string; readonly type: 'deleted-changed' }
	/**
	 * Files moved or renamed from within Orchbee, as VS Code's editors follow such a move, or a file a
	 * tab's text was saved as: each file tab, search editor or new file's takes its file's new input in
	 * its place, staying active, a preview, sticky or unsaved as it was. A tab whose new id another open
	 * tab has already stays as it was.
	 */
	| { readonly moves: readonly FileTabRetarget[]; readonly type: 'tabs-retargeted' }
	/**
	 * Tabs of terminals the Session no longer has: from now on each goes through `terminal`, another one
	 * on the machine of its files, or through none where that is the Workspace's, whose own session
	 * serves it.
	 */
	| {
			readonly ids: readonly string[];
			readonly terminal: string | undefined;
			readonly type: 'tabs-rehomed';
	  }
	/**
	 * Views of this window's own stand in the docked row of the Area `area` from now on, or with null
	 * in the overlay's own row again, behind its tabs. A tab that a Panel shows stays where its Panel
	 * stands.
	 */
	| { readonly area: string | null; readonly ids: readonly string[]; readonly type: 'tabs-docked' }
	/**
	 * The file contents of a Workspace laid out in Areas, which are its tabs there: a content no tab
	 * shows yet joins the row as a pinned tab, behind the active one, and a tab no content names
	 * leaves it without the save question, as its content closed through the Session. A tab a close
	 * waits on stays until the person decides. `closed` names the tabs whose contents are gone, which
	 * can reopen, unlike one whose content only shows another file now.
	 */
	| {
			readonly closed: readonly string[];
			readonly contents: readonly FileTabContentSync[];
			readonly type: 'tabs-synced';
	  }
	/**
	 * Files deleted from within Orchbee, as VS Code closes the editors of a file its Explorer deletes
	 * once the person agreed to lose their unsaved edits: these tabs close without the save question.
	 */
	| { readonly ids: readonly string[]; readonly type: 'tabs-discarded' }
	/** The tab's content gained or lost unsaved edits; gaining them pins a preview tab. */
	| { readonly id: string; readonly type: 'unsaved-changed'; readonly unsaved: boolean }
	/** A new file's first line holds other words. */
	| { readonly id: string; readonly type: 'words-changed'; readonly words: string | undefined };

/** What closing or reopening tabs asks of their host; a save's outcome returns as a later event. */
export type FileTabsEffect =
	/** Open these Panels' files again as contents, in this order. */
	| { readonly kind: 'open'; readonly tabs: readonly ClosedFileTab[] }
	/** Drop these tabs' edits, so content that another tab still shows matches the disk again. */
	| { readonly kind: 'revert'; readonly tabs: readonly FileTab[] }
	/** Save these tabs, then report `close-saved` with the ones that failed. */
	| { readonly kind: 'save'; readonly tabs: readonly FileTab[] };

interface FileTabsTransition {
	readonly effects: readonly FileTabsEffect[];
	readonly tabs: FileTabs;
}

const NO_EFFECTS: readonly FileTabsEffect[] = [];

/** The state one transition works on; it settles into `FileTabs`, sharing what did not change. */
interface FileTabsDraft {
	activeId: string | null;
	anchorId: string | null;
	closed: ClosedFileTab[][];
	pendingClose: PendingFileTabClose | null;
	previewId: string | null;
	recent: string[];
	/** The selected tabs' ids, which settling leaves without those that closed. */
	selected: Set<string>;
	stickyCount: number;
	tabs: FileTab[];
}

function sideId(side: FileTabSide | null): string {
	if (side === null) return '';
	switch (side.kind) {
		case 'conflicts':
			return `${side.side}:${side.resource.key}`;
		case 'disk':
			return `${side.purpose}:${side.resource.key}`;
		case 'empty':
		case 'file':
			return `${side.kind}:${side.resource.key}`;
		case 'git':
			return `${side.ref}:${side.resource.key}`;
		case 'history':
			return `history:${side.entry}:${side.resource.key}`;
		case 'replace':
			return `replace:${side.resource.key}`;
		case 'untitled':
			return `untitled:${side.name}`;
	}
}

/**
 * A tab's id: its kind with its sides' keys and Git references, or the unlocked preview's own, after
 * `machine`, where its files are on another machine than the Workspace's, so the same path on two
 * machines has two tabs. A new file, a search editor and the unlocked preview are on none.
 */
export function fileTabId(input: FileTabInput, machine: string | undefined): string {
	const id = inputId(input);
	const placed =
		input.kind !== 'untitled' &&
		input.kind !== 'search-editor' &&
		(input.kind !== 'markdown-preview' || input.locked);
	// A machine id holds no `/`, and no other id starts with `@`.
	return machine === undefined || !placed ? id : `@${machine}/${id}`;
}

function inputId(input: FileTabInput): string {
	switch (input.kind) {
		case 'file':
		case 'untitled':
			return sideId(input);
		case 'change':
			return `change:${sideId(input.left)}|${sideId(input.right)}`;
		case 'commit-diff':
			return `commit-diff:${input.parent ?? ''}:${input.commit}:${input.repository}`;
		case 'commit-message':
			return `commit-message:${input.resource.key}`;
		case 'git-graph':
			return `git-graph:${input.repository}`;
		case 'git-output':
			return 'git-output';
		case 'markdown-preview':
			return input.locked ? `markdown-preview:${input.resource.key}` : 'markdown-preview';
		case 'multi-diff':
			return `multi-diff:${input.group}:${input.repository}`;
		case 'search-editor':
			return `search-editor:${input.number}`;
		case 'search-file':
			return `search-file:${input.resource.key}`;
		case 'stash-diff':
			return `stash-diff:${input.commit}:${input.repository}`;
	}
}

/**
 * The file a tab shows in an editor that writes it: its own, a search editor's, a commit message's, or
 * the right side of a change, which VS Code's diff editor saves; null for anything else.
 */
export function fileTabFile(input: FileTabInput): FileTabFileInput | null {
	switch (input.kind) {
		case 'change':
			return input.right.kind === 'file' ? input.right : null;
		case 'commit-message':
		case 'search-file':
			return { kind: 'file', resource: input.resource };
		case 'file':
			return input;
		case 'commit-diff':
		case 'git-graph':
		case 'git-output':
		case 'markdown-preview':
		case 'multi-diff':
		case 'search-editor':
		case 'stash-diff':
		case 'untitled':
			return null;
	}
}

/**
 * What a tab shows as a side of a change does: the file it edits, or the right side of a change,
 * whichever version of its file that is; null for anything else.
 */
export function fileTabSide(input: FileTabInput): FileChangeSide | null {
	if (input.kind !== 'change') return fileTabFile(input);
	return input.right.kind === 'untitled' ? null : input.right;
}

/**
 * Whether a tab shows a version of a file that is kept apart from it and cannot be edited, as a commit,
 * the index or its local history has it, on the side its tab is named by.
 */
export function isReadonlyFileTab(input: FileTabInput): boolean {
	return input.kind === 'change' && (input.right.kind === 'git' || input.right.kind === 'history');
}

/** A text a tab edits: a file's, or a new file's. */
type FileTabText = FileTabFileInput | FileTabUntitledInput;

function textOf(side: FileTabSide | null): FileTabText | null {
	return side?.kind === 'file' || side?.kind === 'untitled' ? side : null;
}

/**
 * The two texts a comparison shows, the file or new file selected first on its left, as VS Code's
 * Compare with Selected opens them; null for any other tab.
 */
export function fileTabComparison(
	input: FileTabInput,
): { readonly left: FileTabText; readonly right: FileTabText } | null {
	if (input.kind !== 'change') return null;
	const left = textOf(input.left);
	const right = textOf(input.right);
	return left === null || right === null ? null : { left, right };
}

/** The text that a tab's unsaved edits are of, where the tab shows a change. */
function changedText(input: FileTabInput): FileTabText | null {
	return input.kind === 'change' ? textOf(input.right) : null;
}

/** Whether a tab lists changes, which names no file. */
export function isFileTabChangeList(input: FileTabInput): input is FileTabChangeList {
	switch (input.kind) {
		case 'commit-diff':
		case 'multi-diff':
		case 'stash-diff':
			return true;
		case 'change':
		case 'commit-message':
		case 'file':
		case 'git-graph':
		case 'git-output':
		case 'markdown-preview':
		case 'search-editor':
		case 'search-file':
		case 'untitled':
			return false;
	}
}

/**
 * The path a tab's tooltip shows and same-named tabs are told apart by: its file's, a change's
 * right side's, as VS Code names a diff by its modified side, or that of the repository a multi-diff
 * or a graph is of; empty for a search editor without a file and for Git's output.
 */
export function fileTabPath(input: FileTabInput): string {
	switch (input.kind) {
		case 'change':
			return input.right.kind === 'untitled' ? input.right.name : input.right.resource.path;
		case 'commit-message':
		case 'file':
		case 'markdown-preview':
		case 'search-file':
			return input.resource.path;
		case 'commit-diff':
		case 'git-graph':
		case 'multi-diff':
		case 'stash-diff':
			return input.repository;
		case 'git-output':
		case 'search-editor':
			return '';
		case 'untitled':
			return input.name;
	}
}

function draftOf(tabs: FileTabs): FileTabsDraft {
	return {
		activeId: tabs.activeId,
		anchorId: tabs.anchorId,
		closed: tabs.closed.map((batch) => [...batch]),
		pendingClose: tabs.pendingClose,
		previewId: tabs.previewId,
		recent: [...tabs.recent],
		selected: new Set(tabs.selected),
		stickyCount: tabs.stickyCount,
		tabs: [...tabs.tabs],
	};
}

function sameItems<Item>(left: readonly Item[], right: readonly Item[]): boolean {
	return left.length === right.length && left.every((item, index) => item === right[index]);
}

/** The draft as state, keeping the earlier state, or its arrays, wherever nothing changed. */
function settle(draft: FileTabsDraft, earlier: FileTabs): FileTabs {
	// The tabs that Panels show or docked rows hold stand after the overlay's own row, so the row's
	// places are the tabs' own.
	const row = draft.tabs.filter(isFileTabInRow);
	if (row.length < draft.tabs.length) {
		draft.tabs = [...row, ...draft.tabs.filter((tab) => !isFileTabInRow(tab))];
	}
	const tabs = sameItems(draft.tabs, earlier.tabs) ? earlier.tabs : draft.tabs;
	const recent = sameItems(draft.recent, earlier.recent) ? earlier.recent : draft.recent;
	const chosen = draft.tabs.flatMap(({ id }) => (draft.selected.has(id) ? [id] : []));
	const selected = sameItems(chosen, earlier.selected) ? earlier.selected : chosen;
	// VS Code's anchor counts only while it is selected.
	const anchorId =
		draft.anchorId !== null && chosen.includes(draft.anchorId) ? draft.anchorId : null;
	const closed =
		draft.closed.length === earlier.closed.length &&
		draft.closed.every((batch, index) => sameItems(batch, earlier.closed[index] ?? []))
			? earlier.closed
			: draft.closed;
	if (
		tabs === earlier.tabs &&
		recent === earlier.recent &&
		selected === earlier.selected &&
		closed === earlier.closed &&
		anchorId === earlier.anchorId &&
		draft.activeId === earlier.activeId &&
		draft.pendingClose === earlier.pendingClose &&
		draft.previewId === earlier.previewId &&
		draft.stickyCount === earlier.stickyCount
	) {
		return earlier;
	}
	return {
		activeId: draft.activeId,
		anchorId,
		closed,
		pendingClose: draft.pendingClose,
		previewId: draft.previewId,
		recent,
		selected,
		stickyCount: draft.stickyCount,
		tabs,
	};
}

function indexOfTab(draft: FileTabsDraft, id: string): number {
	return draft.tabs.findIndex((tab) => tab.id === id);
}

function isStickyIndex(draft: FileTabsDraft, index: number): boolean {
	return index >= 0 && index < draft.stickyCount;
}

/**
 * Whether a tab stands in the overlay's own row: no Panel's content shows it and no docked row holds
 * it.
 */
export function isFileTabInRow(tab: FileTab): boolean {
	return tab.panel !== true && tab.area === undefined;
}

/** Whether a tab stands in the overlay's own row. */
function isOwn(tab: FileTab | undefined): boolean {
	return tab !== undefined && isFileTabInRow(tab);
}

/** How many tabs the overlay's own row holds: they lead those that Panels show. */
function ownCount(draft: FileTabsDraft): number {
	return draft.tabs.filter(isOwn).length;
}

/** The tab the overlay's own row shows: the active one, or its most recent while a Panel's is active. */
function shownInRow(draft: FileTabsDraft): string | null {
	return draft.recent.find((id) => isOwn(draft.tabs[indexOfTab(draft, id)])) ?? null;
}

function pin(draft: FileTabsDraft, id: string): void {
	if (draft.previewId === id) draft.previewId = null;
}

/** Shows a tab with the tabs that are selected already. */
function show(draft: FileTabsDraft, id: string): void {
	draft.activeId = id;
	draft.selected.add(id);
	const at = draft.recent.indexOf(id);
	if (at <= 0) return;
	draft.recent.splice(at, 1);
	draft.recent.unshift(id);
}

/** Shows a tab, the only one selected from then on, as an editor VS Code opens is. */
function activate(draft: FileTabsDraft, id: string): void {
	draft.selected.clear();
	show(draft, id);
}

/**
 * Selects a tab with the others and shows it, or lets a selected one go, as VS Code's Ctrl+click does.
 * The only selected one stays.
 */
function toggleSelected(draft: FileTabsDraft, id: string): void {
	if (!draft.selected.has(id)) {
		show(draft, id);
		draft.anchorId = id;
		return;
	}
	if (draft.selected.size === 1) return;
	draft.selected.delete(id);
	if (draft.activeId !== id) return;
	const next = draft.recent.find((other) => draft.selected.has(other));
	if (next !== undefined) show(draft, next);
}

/**
 * Selects every tab from the anchor to this one and shows it, as VS Code's Shift+click does, which lets
 * the selected tabs go that adjoin the anchor on its other side.
 */
function extendSelection(draft: FileTabsDraft, id: string): void {
	const anchorId = draft.anchorId ?? draft.activeId;
	if (anchorId === null) return;
	const from = indexOfTab(draft, anchorId);
	const to = indexOfTab(draft, id);
	const away = from < to ? -1 : 1;
	for (let at = from + away; ; at += away) {
		const beyond = draft.tabs[at];
		if (beyond === undefined || !draft.selected.delete(beyond.id)) break;
	}
	const range = draft.tabs.slice(Math.min(from, to), Math.max(from, to) + 1);
	for (const tab of range) draft.selected.add(tab.id);
	draft.anchorId = anchorId;
	show(draft, id);
}

function select(draft: FileTabsDraft, id: string, selection: FileTabSelection): void {
	// The overlay's own row selects from the tab it shows, whichever Panel's tab is active.
	const shown = shownInRow(draft);
	if (shown !== null && shown !== draft.activeId && isOwn(draft.tabs[indexOfTab(draft, id)])) {
		activate(draft, shown);
		draft.anchorId = null;
	}
	if (selection === 'extend') extendSelection(draft, id);
	else if (selection === 'toggle') toggleSelected(draft, id);
	else if (draft.selected.has(id)) show(draft, id);
	else activate(draft, id);
}

/** Adds a tab to the own row; in the recent order it follows the active tab until it becomes active. */
function insert(draft: FileTabsDraft, index: number, tab: FileTab): void {
	draft.tabs.splice(Math.min(index, ownCount(draft)), 0, tab);
	draft.recent.splice(Math.min(1, draft.recent.length), 0, tab.id);
}

/**
 * Takes a tab out of the row and out of a waiting close. Removing the active tab activates the most
 * recent other one, unless the caller activates another itself; the removed tab's place is returned
 * for Reopen Closed Editor.
 */
function remove(draft: FileTabsDraft, id: string, pickNext: boolean): ClosedFileTab | null {
	const index = indexOfTab(draft, id);
	const tab = draft.tabs[index];
	if (tab === undefined) return null;
	const sticky = isStickyIndex(draft, index);
	if (draft.activeId === id) {
		// A tab of the overlay's own row leaves the front to the row's most recent one, if any.
		const rowNext = isOwn(tab)
			? draft.recent.find((other) => other !== id && isOwn(draft.tabs[indexOfTab(draft, other)]))
			: undefined;
		const next = pickNext ? (rowNext ?? draft.recent.find((other) => other !== id)) : undefined;
		if (next === undefined) draft.activeId = null;
		else activate(draft, next);
	}
	pin(draft, id);
	draft.tabs.splice(index, 1);
	if (sticky) draft.stickyCount -= 1;
	draft.recent.splice(draft.recent.indexOf(id), 1);
	const pending = draft.pendingClose;
	if (pending?.ids.includes(id) === true) {
		draft.pendingClose = { ...pending, ids: pending.ids.filter((other) => other !== id) };
	}
	const { editor, input, machine, panel, terminal } = tab;
	return { editor, id, index, input, machine, panel, sticky, terminal };
}

/**
 * Moves a tab within the own row, which makes it sticky or not by the side of the boundary it lands. A
 * tab that a Panel shows stands where its Panel does.
 */
function move(draft: FileTabsDraft, id: string, toIndex: number): boolean {
	const to = Math.max(0, Math.min(toIndex, ownCount(draft) - 1));
	const from = indexOfTab(draft, id);
	const tab = draft.tabs[from];
	if (tab === undefined || !isOwn(tab) || from === to) return false;
	if (isStickyIndex(draft, from) && to >= draft.stickyCount) draft.stickyCount -= 1;
	else if (!isStickyIndex(draft, from) && to < draft.stickyCount) draft.stickyCount += 1;
	draft.tabs.splice(from, 1);
	draft.tabs.splice(to, 0, tab);
	return true;
}

function stick(draft: FileTabsDraft, id: string): void {
	const index = indexOfTab(draft, id);
	// A docked row keeps the pins of the views it holds.
	if (index < 0 || isStickyIndex(draft, index) || draft.tabs[index]?.area !== undefined) return;
	pin(draft, id);
	move(draft, id, draft.stickyCount);
	draft.stickyCount += 1;
}

function unstick(draft: FileTabsDraft, id: string): void {
	if (!isStickyIndex(draft, indexOfTab(draft, id))) return;
	move(draft, id, draft.stickyCount - 1);
	draft.stickyCount -= 1;
}

/**
 * Stands a view of this window's own in the docked row of an Area, where it is neither sticky nor a
 * preview, or for null in the overlay's own row again.
 */
function dock(draft: FileTabsDraft, id: string, area: string | null): void {
	const tab = draft.tabs[indexOfTab(draft, id)];
	const docked = area ?? undefined;
	if (tab === undefined || tab.panel === true || tab.area === docked) return;
	if (docked !== undefined) {
		unstick(draft, id);
		pin(draft, id);
	}
	draft.tabs[indexOfTab(draft, id)] = { ...tab, area: docked };
}

/** Removes a tab from Reopen Closed Editor's batches, as opening it again does. */
function forget(draft: FileTabsDraft, id: string): void {
	draft.closed = draft.closed
		.map((batch) => batch.filter((entry) => entry.id !== id))
		.filter((batch) => batch.length > 0);
}

/**
 * Records one close's tabs as a batch that Reopen Closed Editor brings back together, without a
 * commit's message, whose commit has read it by then, and a Markdown preview, which VS Code does not
 * reopen.
 */
function remember(draft: FileTabsDraft, closed: readonly (ClosedFileTab | null)[]): void {
	const batch = closed.filter(
		(entry): entry is ClosedFileTab =>
			entry !== null &&
			entry.input.kind !== 'commit-message' &&
			entry.input.kind !== 'markdown-preview',
	);
	if (batch.length === 0) return;
	draft.closed.push(batch);
	let excess = draft.closed.reduce((count, entries) => count + entries.length, 0);
	excess -= MAXIMUM_CLOSED_TABS;
	while (excess > 0) {
		const oldest = draft.closed[0];
		if (oldest === undefined) break;
		const dropped = Math.min(excess, oldest.length);
		oldest.splice(0, dropped);
		if (oldest.length === 0) draft.closed.shift();
		excess -= dropped;
	}
}

interface OpenOptions {
	/** The editor a tab that is not open shows its file in. */
	readonly editor?: FileTabChosenEditor | undefined;
	/** Where the tab goes, or null for right of the active tab. */
	readonly index: number | null;
	/** The machine of the files where that is not the Workspace's. */
	readonly machine?: string | undefined;
	readonly pinned: boolean;
	readonly sticky: boolean;
	/** The terminal whose files a tab that is not open shows. */
	readonly terminal?: string | undefined;
}

/** The index of the tab `id` once it stands before the tab `before`, or last for null or a tab that is gone. */
function indexBefore(
	draft: FileTabsDraft,
	before: string | null | undefined,
	id: string,
): number | null {
	if (before === undefined) return null;
	const found = before === null ? -1 : indexOfTab(draft, before);
	const index = found < 0 ? draft.tabs.length : found;
	const from = indexOfTab(draft, id);
	return from >= 0 && from < index ? index - 1 : index;
}

/**
 * Opens a tab and activates it, as VS Code's group opens an editor with `openPositioning` right: a
 * new tab goes right of the active one and after the sticky tabs, and a new preview replaces the
 * old preview, which counts as replaced rather than closed. An open tab is activated, and pinned or
 * made sticky when asked; opening never makes a pinned tab a preview.
 */
function open(draft: FileTabsDraft, input: FileTabInput, options: OpenOptions): void {
	const { machine, terminal } = options;
	const id = fileTabId(input, machine);
	forget(draft, id);
	const sticky = options.sticky || (options.index !== null && isStickyIndex(draft, options.index));
	const pinned = options.pinned || sticky;
	const index = indexOfTab(draft, id);
	const existing = draft.tabs[index];
	if (existing !== undefined) {
		// The tab takes the latest open's input: a change's title, the change a list reveals, or the file
		// a Markdown preview shows, which the unlocked one reads where the open does, as Git's output is
		// that of the session it was last asked of. A change opened again as it is keeps its own, and its
		// documents.
		if (input.kind === 'markdown-preview') {
			draft.tabs[index] = input.locked
				? { ...existing, input }
				: { ...existing, input, machine, terminal };
		} else if (input.kind === 'git-output') {
			draft.tabs[index] = { ...existing, terminal };
		} else if (
			input.kind === 'change'
				? JSON.stringify(existing.input) !== JSON.stringify(input)
				: isFileTabChangeList(input)
		) {
			draft.tabs[index] = { ...existing, input };
		}
		if (pinned) pin(draft, id);
		activate(draft, id);
		if (options.index !== null) move(draft, id, options.index);
		if (sticky) stick(draft, id);
		return;
	}
	let target: number;
	if (options.index !== null) {
		target = options.index;
	} else {
		const shown = shownInRow(draft);
		target = (shown === null ? -1 : indexOfTab(draft, shown)) + 1;
		if (!sticky && isStickyIndex(draft, target)) target = draft.stickyCount;
	}
	if (sticky) {
		draft.stickyCount += 1;
		if (!isStickyIndex(draft, target)) target = draft.stickyCount - 1;
	}
	const tab: FileTab = {
		deleted: false,
		editor: options.editor,
		id,
		input,
		machine,
		terminal,
		unsaved: false,
	};
	const preview = pinned ? undefined : draft.tabs.find((each) => each.id === draft.previewId);
	// A Panel's content stays until the Session removes it.
	const replaced = preview === undefined || preview.panel === true ? null : preview.id;
	if (replaced === null) {
		insert(draft, target, tab);
	} else {
		if (target > indexOfTab(draft, replaced)) target -= 1;
		remove(draft, replaced, false);
		insert(draft, target, tab);
	}
	if (!pinned) draft.previewId = id;
	activate(draft, id);
}

/**
 * Makes the tabs that Panels show exactly those of `contents`, in their order after the own row's, as
 * `tabs-synced` describes.
 */
function sync(
	draft: FileTabsDraft,
	contents: readonly FileTabContentSync[],
	closed: readonly string[],
): void {
	const named = new Set<string>();
	for (const { editor, input, machine, terminal } of contents) {
		const id = fileTabId(input, machine);
		if (named.has(id)) continue;
		named.add(id);
		const index = indexOfTab(draft, id);
		const existing = draft.tabs[index];
		// A view of this window's own that became a content, as a new file saved, keeps its state.
		if (existing !== undefined) {
			if (existing.panel !== true) {
				unstick(draft, id);
				if (draft.previewId === id) draft.previewId = null;
			} else if (existing.terminal === terminal) {
				continue;
			}
			// A view a docked row held stands where its content does from then on.
			draft.tabs[indexOfTab(draft, id)] =
				existing.area === undefined
					? { ...existing, panel: true, terminal }
					: { ...existing, area: undefined, panel: true, terminal };
			continue;
		}
		forget(draft, id);
		const tab: FileTab = {
			deleted: false,
			editor,
			id,
			input,
			machine,
			panel: true,
			terminal,
			unsaved: false,
		};
		draft.tabs.push(tab);
		if (draft.activeId === null) activate(draft, id);
		if (!draft.recent.includes(id)) draft.recent.push(id);
	}
	// A tab whose text is unsaved stays until that text is saved or given up, as a Workspace's close
	// asks, even once another Client closed its content; this window's closes ask first. The views
	// this window alone holds are no contents.
	const waiting = new Set(draft.pendingClose?.ids ?? []);
	const gone = draft.tabs.flatMap(({ id, panel, unsaved }) =>
		panel !== true || named.has(id) || waiting.has(id) || unsaved ? [] : [id],
	);
	const left = gone.map((id) => remove(draft, id, true));
	remember(
		draft,
		left.filter((entry) => entry !== null && closed.includes(entry.id)),
	);
	const places = new Map([...named].map((id, place) => [id, place]));
	const placeOf = (tab: FileTab): number => (isOwn(tab) ? -1 : (places.get(tab.id) ?? places.size));
	draft.tabs.sort((first, second) => placeOf(first) - placeOf(second));
}

/**
 * Closes tabs in the order given, inactive ones first and the active one last, so the most recent
 * remaining tab becomes active. They form one batch for Reopen Closed Editor.
 */
function close(draft: FileTabsDraft, ids: readonly string[]): void {
	const batch: (ClosedFileTab | null)[] = [];
	let closesActive = false;
	for (const id of new Set(ids)) {
		if (id === draft.activeId) closesActive = true;
		else batch.push(remove(draft, id, true));
	}
	if (closesActive && draft.activeId !== null) batch.push(remove(draft, draft.activeId, true));
	remember(draft, batch);
}

/**
 * The tabs a close takes, in VS Code's closing order: as given, in row order, or, for Close Saved,
 * from the most recent. Close Others pins the tabs it keeps and Close to the Right pins the active
 * tab before closing, as VS Code's commands do.
 */
function chooseClosing(draft: FileTabsDraft, target: FileTabCloseTarget): readonly string[] {
	// Past the named tabs, a close takes only the overlay's own row, never a Panel's content.
	const row = draft.tabs.filter(isOwn);
	switch (target.kind) {
		case 'tabs':
			return target.ids;
		case 'active': {
			const activeId = draft.activeId;
			if (activeId === null || !row.some((tab) => tab.id === activeId)) return [];
			if (!isStickyIndex(draft, indexOfTab(draft, activeId))) {
				const others = row
					.slice(draft.stickyCount)
					.flatMap(({ id }) => (id !== activeId && draft.selected.has(id) ? [id] : []));
				return [activeId, ...others];
			}
			const next = draft.recent.find((id) => {
				const index = indexOfTab(draft, id);
				return isOwn(draft.tabs[index]) && !isStickyIndex(draft, index);
			});
			if (next !== undefined) activate(draft, next);
			return [];
		}
		case 'overlay':
			return row.map((tab) => tab.id);
	}
}

/** Where a tab reads its files: the terminal's session it opened them in, and their machine. */
type FileTabPlace = Pick<FileTab, 'machine' | 'terminal'>;

/**
 * Gives the tab at `index` another id and input in its place and state, and the session and machine
 * of `place` where given.
 */
function renew(
	draft: FileTabsDraft,
	index: number,
	id: string,
	input: FileTabInput,
	place?: FileTabPlace,
): void {
	const tab = draft.tabs[index];
	if (tab === undefined) return;
	const follow = (each: string): string => (each === tab.id ? id : each);
	draft.tabs[index] =
		place === undefined
			? { ...tab, id, input }
			: { ...tab, id, input, machine: place.machine, terminal: place.terminal };
	if (draft.activeId === tab.id) draft.activeId = id;
	if (draft.anchorId === tab.id) draft.anchorId = id;
	if (draft.previewId === tab.id) draft.previewId = id;
	draft.recent = draft.recent.map(follow);
	draft.selected = new Set([...draft.selected].map(follow));
	const pending = draft.pendingClose;
	if (pending?.ids.includes(tab.id) === true) {
		draft.pendingClose = { ...pending, ids: pending.ids.map(follow) };
	}
}

function changeMarkdownPreview(
	draft: FileTabsDraft,
	id: string,
	input: FileTabMarkdownPreviewInput,
	from: string | undefined,
): void {
	const tab = draft.tabs[indexOfTab(draft, id)];
	const shown = tab?.input;
	if (tab === undefined || shown?.kind !== 'markdown-preview') return;
	const source = from === undefined ? undefined : draft.tabs[indexOfTab(draft, from)];
	const place: FileTabPlace = source ?? tab;
	const { locked, resource } = input;
	if (
		shown.locked === locked &&
		shown.resource.path === resource.path &&
		place.machine === tab.machine &&
		place.terminal === tab.terminal
	) {
		return;
	}
	const changedId = fileTabId(input, place.machine);
	if (changedId !== id) remove(draft, changedId, true);
	const { machine, terminal } = place;
	renew(draft, indexOfTab(draft, id), changedId, input, { machine, terminal });
}

function changeGitGraph(
	draft: FileTabsDraft,
	id: string,
	input: FileTabGitGraphInput,
	terminal: string | undefined,
): void {
	const index = indexOfTab(draft, id);
	const tab = draft.tabs[index];
	if (tab?.input.kind !== 'git-graph') return;
	const changedId = fileTabId(input, tab.machine);
	if (changedId === id || indexOfTab(draft, changedId) >= 0) return;
	forget(draft, changedId);
	const place = terminal === undefined ? undefined : { machine: tab.machine, terminal };
	renew(draft, index, changedId, input, place);
}

function replaceDiff(draft: FileTabsDraft, id: string, input: FileTabChange): void {
	const tab = draft.tabs[indexOfTab(draft, id)];
	if (tab?.input.kind !== 'change') return;
	const replacedId = fileTabId(input, tab.machine);
	forget(draft, replacedId);
	if (replacedId !== id) remove(draft, replacedId, true);
	renew(draft, indexOfTab(draft, id), replacedId, input);
	pin(draft, replacedId);
}

/** Whether what a tab shows can take a file's place: a file's text, a search editor, or a new file's. */
function isRetargetable({ kind }: FileTabInput): boolean {
	return (
		kind === 'file' || kind === 'search-editor' || kind === 'search-file' || kind === 'untitled'
	);
}

function changeSearch(draft: FileTabsDraft, id: string, search: FileTabSearch): void {
	const index = indexOfTab(draft, id);
	const tab = draft.tabs[index];
	if (tab?.input.kind === 'search-editor') {
		draft.tabs[index] = { ...tab, input: { ...tab.input, search } };
	}
}

/**
 * Gives moved files' tabs their new inputs, each in its place and state. The moves read the tabs as
 * they were, as one file operation moves its files at once: a move from a path no tab had, or to a
 * path whose tab is open or that an earlier move took, leaves its tab as it was.
 */
function retarget(draft: FileTabsDraft, moves: readonly FileTabRetarget[]): void {
	const opened = new Set(draft.tabs.map((tab) => tab.id));
	const taken = new Set(opened);
	for (const moved of moves) {
		const index = indexOfTab(draft, moved.id);
		const tab = draft.tabs[index];
		if (!opened.has(moved.id) || tab === undefined || !isRetargetable(tab.input)) continue;
		// A file moves on its own machine.
		const id = fileTabId(moved.input, tab.machine);
		const samePath =
			(tab.input.kind === 'file' || tab.input.kind === 'search-file') &&
			tab.input.resource.path === moved.input.resource.path;
		const unchanged = id === moved.id ? samePath : taken.has(id);
		if (unchanged) continue;
		taken.add(id);
		forget(draft, id);
		renew(draft, index, id, moved.input);
	}
}

/**
 * The tabs a command run on a tab acts on, as VS Code's do: that tab, and where it is selected the
 * others selected with it after it, left to right.
 */
export function selectedFileTabs(tabs: FileTabs, id: string): readonly FileTab[] {
	const ids = tabs.selected.includes(id) ? tabs.selected : [];
	const others = tabs.tabs.filter((tab) => tab.id !== id && ids.includes(tab.id));
	return [...tabs.tabs.filter((tab) => tab.id === id), ...others];
}

/**
 * The tabs in the order the window shows them: the files in the Workspace's Panels, Area by Area,
 * then the overlay's own, which the floating window's row ends with, and after them the views that
 * docked rows hold.
 */
export function shownFileTabs({ tabs }: Pick<FileTabs, 'tabs'>): readonly FileTab[] {
	const inPanels = tabs.filter(({ panel }) => panel === true);
	return inPanels.length === 0
		? tabs
		: [...inPanels, ...tabs.filter(({ panel }) => panel !== true)];
}

/**
 * The tabs a close of `ids` asks about, as VS Code's group asks for its editors: each with unsaved
 * edits, except a change whose file or new file has its own tab open, which asks when it closes, and
 * one more change of a file already asked about.
 */
export function unsavedFileTabs(
	tabs: readonly FileTab[],
	ids: readonly string[],
): readonly FileTab[] {
	const openIds = new Set(tabs.map((tab) => tab.id));
	const asked = new Set<string>();
	return tabs.filter((tab) => {
		if (!tab.unsaved || !ids.includes(tab.id)) return false;
		const text = changedText(tab.input);
		if (text === null) return true;
		const id = fileTabId(text, tab.machine);
		if (openIds.has(id) || asked.has(id)) return false;
		asked.add(id);
		return true;
	});
}

/**
 * A close of tabs without unsaved edits happens at once. Otherwise the first unsaved tab activates,
 * unless it is the active one, so the person sees it behind the save question, and nothing closes until
 * the decision: Cancel keeps every tab, Don't Save closes them all after dropping the edits, and Save
 * All closes the ones that saved. One close waits at a time.
 */
function requestClose(draft: FileTabsDraft, target: FileTabCloseTarget): readonly FileTabsEffect[] {
	const ids = [...new Set(chooseClosing(draft, target))].filter((id) => indexOfTab(draft, id) >= 0);
	if (ids.length === 0) return NO_EFFECTS;
	const unsaved = unsavedFileTabs(draft.tabs, ids);
	const first = ids.find((id) => unsaved.some((tab) => tab.id === id));
	if (first === undefined) {
		close(draft, ids);
		return NO_EFFECTS;
	}
	if (first !== draft.activeId) activate(draft, first);
	draft.pendingClose = { ids, phase: 'deciding' };
	return NO_EFFECTS;
}

/**
 * Reopens the last batch of closed tabs pinned, each in the editor the person chose for it and at its
 * old place when that keeps its stickiness, and activates the tab that closed last, as VS Code's batch
 * reopen ends. They reopen last closed first, so each place is the one recorded when it closed and the
 * row comes back as it was. Opening a tab drops it from the batches, so every remembered tab is closed.
 * The files Panels showed come back as contents, which their host opens.
 */
function reopen(draft: FileTabsDraft): readonly FileTabsEffect[] {
	const closed = draft.closed.pop() ?? [];
	const batch = closed.filter((entry) => entry.panel !== true);
	for (let at = batch.length - 1; at >= 0; at -= 1) {
		const entry = batch[at];
		if (entry === undefined) continue;
		const fits = entry.sticky === isStickyIndex(draft, entry.index);
		open(draft, entry.input, {
			editor: entry.editor,
			index: fits ? entry.index : null,
			pinned: true,
			machine: entry.machine,
			sticky: entry.sticky,
			terminal: entry.terminal,
		});
	}
	const last = batch.at(-1);
	if (last !== undefined) activate(draft, last.id);
	const inPanels = closed.filter((entry) => entry.panel === true);
	return inPanels.length === 0 ? NO_EFFECTS : [{ kind: 'open', tabs: inPanels }];
}

/** Brings back a tab with unsaved edits, which are never a preview's. */
function restore(
	draft: FileTabsDraft,
	{
		active,
		editor,
		index,
		input,
		machine,
		sticky,
		terminal,
	}: Extract<FileTabsEvent, { type: 'tab-restored' }>,
): void {
	const id = fileTabId(input, machine);
	const openIndex = indexOfTab(draft, id);
	const existing = draft.tabs[openIndex];
	if (existing === undefined) {
		forget(draft, id);
		const { stickyCount } = draft;
		const at = sticky ? Math.min(index, stickyCount) : Math.max(index, stickyCount);
		insert(draft, at, { deleted: false, editor, id, input, machine, terminal, unsaved: true });
		if (sticky) draft.stickyCount += 1;
	} else if (editor !== undefined && existing.editor === undefined) {
		draft.tabs[openIndex] = { ...existing, editor };
	}
	pin(draft, id);
	if (active || draft.activeId === null) activate(draft, id);
}

function decide(
	draft: FileTabsDraft,
	pending: PendingFileTabClose,
	decision: 'cancel' | 'discard' | 'save',
): readonly FileTabsEffect[] {
	const unsaved = unsavedFileTabs(draft.tabs, pending.ids);
	if (decision === 'cancel') {
		draft.pendingClose = null;
		return NO_EFFECTS;
	}
	if (decision === 'save' && unsaved.length > 0) {
		draft.pendingClose = { ...pending, phase: 'saving' };
		return [{ kind: 'save', tabs: unsaved }];
	}
	draft.pendingClose = null;
	close(draft, pending.ids);
	return unsaved.length > 0 ? [{ kind: 'revert', tabs: unsaved }] : NO_EFFECTS;
}

/**
 * A comparison goes with the tab of a new file it shows, as VS Code's goes once the new file is saved
 * as a file or let go.
 */
function closeWithNewFiles(draft: FileTabsDraft): void {
	const ids = new Set(draft.tabs.map((tab) => tab.id));
	const gone = (side: FileTabSide | null): boolean =>
		side?.kind === 'untitled' && !ids.has(fileTabId(side, undefined));
	const closing = draft.tabs.filter(
		({ input }) => input.kind === 'change' && (gone(input.left) || gone(input.right)),
	);
	for (const { id } of closing) remove(draft, id, true);
}

/**
 * The tab model's transitions. Events about tabs that are not open, decisions without a waiting
 * close and requests that change nothing leave the state as it was, the same object.
 */
export function transitionFileTabs(tabs: FileTabs, event: FileTabsEvent): FileTabsTransition {
	const draft = draftOf(tabs);
	let effects = NO_EFFECTS;
	switch (event.type) {
		case 'file-opened':
			open(draft, event.input, {
				editor: event.editor,
				index: indexBefore(draft, event.before, fileTabId(event.input, event.machine)),
				machine: event.machine,
				pinned: !event.preview,
				sticky: false,
				terminal: event.terminal,
			});
			if (event.area !== undefined) {
				dock(draft, fileTabId(event.input, event.machine), event.area);
			}
			break;
		case 'diff-replaced':
			replaceDiff(draft, event.id, event.input);
			break;
		case 'editor-chosen': {
			const index = indexOfTab(draft, event.id);
			const tab = draft.tabs[index];
			const editor = event.editor ?? undefined;
			if (tab !== undefined && tab.editor !== editor) draft.tabs[index] = { ...tab, editor };
			break;
		}
		case 'git-graph-changed':
			changeGitGraph(draft, event.id, event.input, event.terminal);
			break;
		case 'markdown-preview-changed':
			changeMarkdownPreview(draft, event.id, event.input, event.from);
			break;
		case 'reopen-requested':
			effects = reopen(draft);
			break;
		case 'search-changed':
			changeSearch(draft, event.id, event.search);
			break;
		case 'tab-activated':
			if (indexOfTab(draft, event.id) >= 0) activate(draft, event.id);
			break;
		case 'tab-kept':
			pin(draft, event.id);
			break;
		case 'tab-previewed': {
			const tab = draft.tabs[indexOfTab(draft, event.id)];
			if (tab?.panel === true && !tab.unsaved) draft.previewId = event.id;
			break;
		}
		case 'tab-moved':
			if (move(draft, event.id, event.index)) pin(draft, event.id);
			break;
		case 'tab-selected':
			if (indexOfTab(draft, event.id) >= 0) select(draft, event.id, event.selection);
			break;
		case 'tab-restored':
			restore(draft, event);
			break;
		case 'tab-stuck':
			stick(draft, event.id);
			break;
		case 'tab-unstuck':
			unstick(draft, event.id);
			break;
		case 'deleted-changed': {
			const index = indexOfTab(draft, event.id);
			const tab = draft.tabs[index];
			if (tab !== undefined && tab.deleted !== event.deleted) {
				draft.tabs[index] = { ...tab, deleted: event.deleted };
			}
			break;
		}
		case 'unsaved-changed': {
			const index = indexOfTab(draft, event.id);
			const tab = draft.tabs[index];
			if (tab === undefined || tab.unsaved === event.unsaved) break;
			draft.tabs[index] = { ...tab, unsaved: event.unsaved };
			if (event.unsaved) pin(draft, event.id);
			break;
		}
		case 'words-changed': {
			const index = indexOfTab(draft, event.id);
			const tab = draft.tabs[index];
			if (tab !== undefined && tab.words !== event.words) {
				draft.tabs[index] = { ...tab, words: event.words };
			}
			break;
		}
		case 'tabs-retargeted':
			retarget(draft, event.moves);
			break;
		case 'tabs-synced':
			sync(draft, event.contents, event.closed);
			break;
		case 'tabs-rehomed':
			for (const id of event.ids) {
				const index = indexOfTab(draft, id);
				const tab = draft.tabs[index];
				if (tab !== undefined) draft.tabs[index] = { ...tab, terminal: event.terminal };
			}
			break;
		case 'tabs-docked':
			for (const id of event.ids) dock(draft, id, event.area);
			break;
		case 'tabs-discarded': {
			// A close waiting on the save question keeps its tabs; their files show as deleted.
			if (draft.pendingClose !== null) break;
			const ids = [...new Set(event.ids)].filter((id) => indexOfTab(draft, id) >= 0);
			const unsaved = unsavedFileTabs(draft.tabs, ids);
			close(draft, ids);
			if (unsaved.length > 0) effects = [{ kind: 'revert', tabs: unsaved }];
			break;
		}
		case 'close-requested':
			if (draft.pendingClose === null) effects = requestClose(draft, event.target);
			break;
		case 'close-decided':
			if (draft.pendingClose?.phase === 'deciding') {
				effects = decide(draft, draft.pendingClose, event.decision);
			}
			break;
		case 'close-saved': {
			const pending = draft.pendingClose;
			if (pending?.phase !== 'saving') break;
			const failed = new Set(event.failedIds);
			draft.pendingClose = null;
			close(
				draft,
				pending.ids.filter((id) => !failed.has(id)),
			);
			break;
		}
	}
	closeWithNewFiles(draft);
	return { effects, tabs: settle(draft, tabs) };
}

/** What a later run restores a tab with. */
interface FileTabSnapshot {
	/** The editor the person chose for its file; absent for the one the file's name opens in. */
	readonly editor?: FileTabChosenEditor | undefined;
	readonly input: FileTabRestorableInput;
	/** The machine of its files where that is not the Workspace's. */
	readonly machine?: string | undefined;
	/** The terminal whose files it shows; absent for the Workspace's own. */
	readonly terminal?: string | undefined;
}

/**
 * What a Workspace's tabs keep from one run to the next: the row of restorable tabs with its active,
 * preview and sticky tabs. The recent order, unsaved edits and Reopen Closed Editor stay in memory.
 */
export interface FileTabsSnapshot {
	readonly activeIndex: number;
	readonly previewIndex: number | null;
	readonly stickyCount: number;
	/** The row, left to right. */
	readonly tabs: readonly FileTabSnapshot[];
}

function isRestorableSide(side: FileTabSide): side is FileTabRestorableSide {
	switch (side.kind) {
		case 'conflicts':
		case 'disk':
		case 'replace':
		case 'untitled':
			return false;
		case 'empty':
		case 'file':
		case 'git':
		case 'history':
			return true;
	}
}

/** What a later run restores a tab with; null for one it does not restore. */
export function restorableInput(input: FileTabInput): FileTabRestorableInput | null {
	// A list restores where it is left, as VS Code's multi-diff reveals nothing then.
	if (isFileTabChangeList(input)) return { ...input, reveal: null };
	// A new file's text and Git's output are in memory alone, and a commit's message is its commit's.
	if (input.kind === 'untitled' || input.kind === 'git-output' || input.kind === 'commit-message') {
		return null;
	}
	if (input.kind !== 'change') return input;
	const { left, right } = input;
	return (left === null || isRestorableSide(left)) && isRestorableSide(right)
		? { ...input, left, right }
		: null;
}

/**
 * The `limit` most recently active restorable tabs as a later run restores them, in row order, the
 * most recent of them active; null without any.
 */
export function snapshotFileTabs(tabs: FileTabs, limit: number): FileTabsSnapshot | null {
	const snapshots = new Map<string, FileTabSnapshot>();
	for (const { editor, id, input, machine, terminal } of tabs.tabs) {
		const restorable = restorableInput(input);
		if (restorable !== null) snapshots.set(id, { editor, input: restorable, machine, terminal });
	}
	const kept = new Set(tabs.recent.filter((id) => snapshots.has(id)).slice(0, limit));
	const row = tabs.tabs.flatMap(({ id }) => {
		const snapshot = kept.has(id) ? snapshots.get(id) : undefined;
		return snapshot === undefined ? [] : [{ id, snapshot }];
	});
	const activeId = tabs.recent.find((id) => kept.has(id));
	const activeIndex = row.findIndex((tab) => tab.id === activeId);
	if (activeIndex < 0) return null;
	const previewIndex = row.findIndex((tab) => tab.id === tabs.previewId);
	return {
		activeIndex,
		previewIndex: previewIndex < 0 ? null : previewIndex,
		stickyCount: tabs.tabs.slice(0, tabs.stickyCount).filter((tab) => kept.has(tab.id)).length,
		tabs: row.map((tab) => tab.snapshot),
	};
}

/**
 * The tabs a snapshot restores, every one saved, the active one most recent and the rest in row
 * order; null for a snapshot that breaks the row's rules.
 */
export function restoreFileTabs(snapshot: FileTabsSnapshot): FileTabs | null {
	const tabs = snapshot.tabs.map(
		({ editor, input, machine, terminal }): FileTab => ({
			deleted: false,
			editor,
			id: fileTabId(input, machine),
			input,
			machine,
			terminal,
			unsaved: false,
		}),
	);
	const ids = tabs.map((tab) => tab.id);
	const { activeIndex, previewIndex, stickyCount } = snapshot;
	const active = tabs[activeIndex];
	const preview = previewIndex === null ? null : tabs[previewIndex];
	if (
		active === undefined ||
		preview === undefined ||
		new Set(ids).size !== ids.length ||
		!Number.isInteger(stickyCount) ||
		stickyCount < 0 ||
		stickyCount > tabs.length ||
		(previewIndex !== null && previewIndex < stickyCount)
	) {
		return null;
	}
	return {
		activeId: active.id,
		anchorId: null,
		closed: [],
		pendingClose: null,
		previewId: preview?.id ?? null,
		recent: [active.id, ...ids.filter((id) => id !== active.id)],
		selected: [active.id],
		stickyCount,
		tabs,
	};
}
