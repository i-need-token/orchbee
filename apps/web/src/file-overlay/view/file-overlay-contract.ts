import type {
	ActionExecution,
	ActionExecutionContext,
	ActionInvocationSource,
	ActionResult,
	ActionRuntime,
	ActionScope,
} from '@orchbee/actions';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import type { ProductIconName } from '@orchbee/ui/components';
import type { ComponentType, ReactNode, Ref } from 'react';

import type { CodeEditorSearchSeed, CodeEditorTextHandle } from '../../code-editor';
import type { FileEntry, FilePathRules, FileResource, FileResult } from '../../file-session';
import type {
	FloatingFrameInsets,
	FloatingFramePipPosition,
	FloatingFramePipSize,
	FloatingFrameRegionElements,
} from '../../floating-frame';
import type { PointerDrag, PointerDropTarget } from '../../pointer-drag';
import type { FileChangeSide, FileTabChange, FileTabStashDiff } from '../file-tab-inputs';
import type { FileOverlayDiffView, FileOverlayEvent, FileTab, FileTabSelection } from '../model';
import type { FileOverlayStore, FileTabContents } from '../workspace-stores';

/** Opens the files that a drag over the overlay's frame holds. */
export interface FileOverlayFrameDrop {
	/** Whether a drop of what `drag` carries would open a file. */
	readonly accepts: (drag: PointerDrag) => boolean;
	/**
	 * Opens what `drag` carries: before the tab with the id `before`, or last for null, where it was
	 * released on the row, and wherever new tabs go otherwise.
	 */
	readonly open: (drag: PointerDrag, before?: string | null) => void;
}

/** What invoked one of the overlay's controls, as its Action reports the outcome. */
export type FileOverlayCommandSource = 'button' | 'keyboard' | 'pointer';

/** An item of one of the overlay's menus. */
export interface FileOverlayMenuCommand {
	/** Whether VS Code's check stands by the item; absent for an item that shows none. */
	readonly checked?: boolean | undefined;
	readonly disabled: boolean;
	readonly id: string;
	readonly kind: 'command';
	readonly label: string;
	/** Runs the item's Action as chosen from the menu. */
	readonly run: () => void;
	/** The keys that run the item's Action now, absent while nothing binds it. */
	readonly shortcut: string | undefined;
}

/** One row of one of the overlay's menus: an item, or the line between two of VS Code's groups. */
export type FileOverlayMenuEntry =
	| FileOverlayMenuCommand
	| { readonly id: string; readonly kind: 'separator' };

/** One row of a title menu, which can be a submenu of such rows. */
export type FileOverlayTitleMenuEntry =
	| FileOverlayMenuEntry
	| {
			readonly entries: readonly FileOverlayMenuEntry[];
			readonly id: string;
			readonly kind: 'submenu';
			readonly label: string;
	  };

/** A title action that VS Code shows as a button, one of its `navigation` group. */
export interface FileOverlayTitleButton extends FileOverlayMenuCommand {
	readonly icon: ProductIconName;
	/** The dropdown of a split button, VS Code's beside the button itself. */
	readonly menu?:
		| {
				/** Reads its rows as it opens. */
				readonly entries: () => readonly FileOverlayMenuEntry[];
				readonly label: string;
		  }
		| undefined;
}

/**
 * The active tab's title actions, which VS Code shows at the end of the tab row: its `navigation`
 * group as buttons, then More Actions with its other groups.
 */
export interface FileOverlayTitleActions {
	readonly buttons: readonly FileOverlayTitleButton[];
	/** More Actions' items; empty, it leaves More Actions out. */
	readonly more: readonly FileOverlayMenuEntry[];
}

/** How the Workbench reaches the shown overlay. */
export interface FileOverlayHandle {
	/**
	 * Gives the active tab's last breadcrumb the keys once the overlay shows the change just dispatched,
	 * and opens its folder for `select`, as VS Code's Focus Breadcrumbs and Focus and Select Breadcrumbs
	 * do. Nothing happens while no breadcrumbs show.
	 */
	focusBreadcrumbs(select: boolean): void;
	/**
	 * Gives the overlay the keys once it shows the change just dispatched: the active tab while the
	 * overlay is open, as VS Code focuses the editor it opens, or picture-in-picture while it stays
	 * shrunk. Nothing happens while the overlay is closed, nor once `stands` answers false, as when the
	 * keys the ask was for went elsewhere before the view or its content could take them.
	 */
	focus(stands?: () => boolean): void;
	/**
	 * Gives the overlay's own row the keys as `focus` does, whichever tab is active, where a Panel's
	 * view would take them for its tab: open, the row's tab, which then acts; shrunk,
	 * picture-in-picture.
	 */
	focusRow(): void;
	/**
	 * The same seed while that editor has the keys, or had them before Action search or a menu took
	 * them, as a new search editor reads it; null otherwise.
	 */
	heldSearchSeed(): CodeEditorSearchSeed | null;
	/**
	 * What Find in Files seeds its search from in the active tab's text editor, as VS Code's seeds
	 * from its active editor; null while no text editor shows or it gives nothing.
	 */
	searchSeed(): CodeEditorSearchSeed | null;
}

/** The Actions the overlay's controls run; each runs as a press of its control. */
export interface FileOverlayCommands {
	/** Close Others for one tab: its close button while Alt is held. */
	readonly closeOtherTabs: (tabId: string, source: FileOverlayCommandSource) => void;
	/** Closes the overlay with every tab in it: picture-in-picture's close button. */
	readonly closeOverlay: () => void;
	/** Close Editor for one tab alone, as what it shows or the editor picker asks. */
	readonly closeTab: (tabId: string, source: FileOverlayCommandSource) => void;
	/**
	 * Close Editor for a tab of the row and, where it is selected, the tabs selected with it: its close
	 * button or a middle click.
	 */
	readonly closeTabWithSelected: (tabId: string, source: FileOverlayCommandSource) => void;
	/** Keep Editor for the preview tab, which a double-click runs. */
	readonly keepTab: (tabId: string, source: FileOverlayCommandSource) => void;
	/**
	 * Moves tabs to stand before another one in the row, or last for null: the release of a drag along
	 * the row.
	 */
	readonly moveTabs: (
		tabIds: readonly string[],
		before: string | null,
		source: FileOverlayCommandSource,
	) => void;
	/** New Untitled Text File: a double-click on the row's free end, as VS Code's tab bar takes one. */
	readonly newUntitledFile: (source: FileOverlayCommandSource) => void;
	/** The menu of the row's free end as it opens: the items VS Code's tab bar menu shows. */
	readonly rowMenu: () => readonly FileOverlayMenuEntry[];
	/** Reveal in Explorer View for one tab: its placeholder's button where its path is a folder. */
	readonly revealTab: (tabId: string, source: FileOverlayCommandSource) => void;
	/**
	 * Save for one tab, which saves the file a command of its editor changed; resolves with whether it
	 * saved.
	 */
	readonly saveTab: (tabId: string) => Promise<boolean>;
	/**
	 * Shows one tab: a press on it, or a key that moves along the row. `selection` says what becomes of
	 * the tabs selected before it, which without one are let go.
	 */
	readonly selectTab: (
		tabId: string,
		source: FileOverlayCommandSource,
		selection?: FileTabSelection,
	) => void;
	/** One tab's menu as it opens: the items VS Code's tab menu shows for that tab, in its groups. */
	readonly tabMenu: (tabId: string) => readonly FileOverlayMenuEntry[];
	/** The title actions VS Code shows while a tab is active. */
	readonly titleActions: (tabId: string) => FileOverlayTitleActions;
	/** Expand, or Restore while the tier is full: the Action that `Mod+K Mod+M` runs. */
	readonly toggleFull: () => void;
	/** Unpin Editor for a sticky tab and, where it is selected, the tabs selected with it: its pin button. */
	readonly unpinTab: (tabId: string, source: FileOverlayCommandSource) => void;
}

/** An item, or a separator with an optional label, of one of the quick input's picks. */
type FileOverlayPickEntry<Value> =
	| {
			readonly description?: string | undefined;
			/** VS Code's icon for the file named so, before the label. */
			readonly icon?:
				| { readonly kind: 'file'; readonly name: string; readonly path: string }
				| undefined;
			readonly id: string;
			readonly kind: 'item';
			readonly label: string;
			readonly value: Value;
	  }
	| { readonly kind: 'separator'; readonly label?: string | undefined };

type FileOverlayQuickInputOutcome<Value> =
	| { readonly kind: 'accepted'; readonly value: Value }
	| { readonly kind: 'cancelled' };

/** The window's shared quick input, where the info row asks what VS Code's status bar asks there. */
interface FileOverlayQuickInput {
	/** One line of text, checked as it changes, as Go to Line takes a line number. */
	input(request: {
		/** The field's accessible name. */
		readonly title?: string | undefined;
		readonly validate?:
			| ((
					value: string,
					signal: AbortSignal,
			  ) => Promise<{
					readonly message: string;
					readonly severity: 'error' | 'info' | 'warning';
			  } | null>)
			| undefined;
		/** What the field opens with. */
		readonly value?: string | undefined;
		/** The part of that value selected as the field opens, in place of all of it. */
		readonly valueSelection?: readonly [start: number, end: number] | undefined;
	}): Promise<FileOverlayQuickInputOutcome<string>>;
	pick<Value>(request: {
		/** The item active first, the first one unless this names another. */
		readonly activation?: { readonly id: string } | undefined;
		readonly entries: readonly FileOverlayPickEntry<Value>[];
		readonly matchOnDescription?: boolean | undefined;
		readonly placeholder?: string | undefined;
		/** Ends the pick as cancelled once it aborts. */
		readonly signal?: AbortSignal | undefined;
		/** The pick's accessible name. */
		readonly title?: string | undefined;
	}): Promise<FileOverlayQuickInputOutcome<Value>>;
}

/** What a link of a Markdown document leads to on the Workspace's machine. */
export interface FileOverlayMarkdownTarget {
	/** What stands there; a place past the Workspace's boundary is not looked at. */
	readonly kind: 'directory' | 'file' | 'missing' | 'outside-scope';
	readonly resource: FileResource;
}

/** The file an image's path in a Markdown document means, whether it exists or not. */
export interface FileOverlayMarkdownImage {
	/** Whether it lies in the document's own folder, or for a new file below the Workspace's root. */
	readonly beside: boolean;
	readonly resource: FileResource;
}

/** How a Markdown preview reaches what its document names outside itself. */
export interface FileOverlayMarkdownLinks {
	/**
	 * What a link's path in `document`, or in a new file where it is null, leads to among the files of
	 * its tab: the Workspace's, or with `terminal` that terminal's; null where the path has no folder to
	 * start from, and once the signal ends. Nothing at a name without an extension leads to the
	 * Markdown file of that name, as VS Code follows it.
	 */
	readonly follow: (
		document: FileResource | null,
		path: string,
		signal: AbortSignal,
		terminal: string | null,
	) => Promise<FileOverlayMarkdownTarget | null>;
	/** The image that `path` in `document` means; null as for `follow`. */
	readonly locate: (
		document: FileResource | null,
		path: string,
		signal: AbortSignal,
		terminal: string | null,
	) => Promise<FileOverlayMarkdownImage | null>;
	/** Opens an address outside the machine's files where the person's other links open. */
	readonly openAddress: (address: string) => void;
	/** Shows a folder a link leads to in the Explorer, selected and with the keys. */
	readonly revealFolder: (folder: FileResource) => void;
}

/** What the text editor in the overlay needs of the Workbench around it. */
export interface FileOverlayEditorHost {
	/** The runtime where the editor's own commands join the Workbench's Actions. */
	readonly actionRuntime: ActionRuntime;
	/** The Workbench's scope, under which the editor's commands resolve. */
	readonly actionScope: ActionScope;
	/** Whether a text field in one of the Workbench's focus regions has the keys. */
	readonly hasTextFieldFocus: () => boolean;
	/**
	 * Whether `target` lies in one of the Workbench's focus regions, which takes the keys from the
	 * editor. Focus outside them, as in Action search or a menu, leaves the editor its commands.
	 */
	readonly inFocusRegion: (target: EventTarget) => boolean;
	/** Shows what VS Code's editor commands say in an information message. */
	readonly inform: (message: string) => void;
	readonly markdownLinks: FileOverlayMarkdownLinks;
	/** Where the info row's commands ask what VS Code's ask in its quick input. */
	readonly quickInput: FileOverlayQuickInput;
	/**
	 * Runs an Action a person invoked from one of the overlay's controls, and says its refusal or
	 * failure when nothing else did.
	 */
	readonly reportActionOutcome: (
		source: ActionInvocationSource,
		start: () => ActionExecution<unknown>,
	) => void;
	/** Opens Action search on Actions: the editor menu's last item, where VS Code's is Command Palette. */
	readonly searchActions: () => void;
	/** The keys that open Action search on Actions, absent while a configured command holds them. */
	readonly searchActionsShortcut: string | undefined;
	/** The keys bound to an Action now, absent while nothing binds it. */
	readonly shortcutLabelForAction: (actionId: string) => string | undefined;
	/**
	 * Takes a replace made from the Search view back where it is the newest change of the active tab's
	 * file, as its Undo does; false where there is none, so that the text's own Undo runs.
	 */
	readonly undoReplace: () => boolean;
}

/** One change a multi-diff tab lists, with the sides its diff compares, as VS Code's multi-diff does. */
export interface FileOverlayChange {
	/** The side the change ends with; null for a deletion. */
	readonly modified: FileChangeSide | null;
	readonly name: string;
	/** The side the change starts from; null for an addition. */
	readonly original: FileChangeSide | null;
	/** The file Source Control shows the change at, whose path keys it in the list and a reveal names. */
	readonly resource: FileResource;
}

/** Where a repository lists a file, as VS Code's Git looks an editor's file up in its groups. */
export interface FileOverlayFileChanges {
	/** Whether Merge Changes lists it. */
	readonly merge: boolean;
	/** Whether Staged Changes lists it. */
	readonly staged: boolean;
	/** Whether Changes lists it, as it lists an untracked file. */
	readonly unstaged: boolean;
}

/** Where the Workspace's files are: its root, null without one, and how its machine spells paths. */
export interface FileOverlayPlace {
	readonly root: string | null;
	readonly rules: FilePathRules;
}

/** The versions of a file that VS Code's Git gives its Quick Diff to compare the file's text with. */
export interface FileOverlayQuickDiffVersions {
	/** Whether it compares with `HEAD`'s, as for a file that Staged Changes lists. */
	readonly head: boolean;
	/** Whether it compares with the index's, as for a file Git tracks outside a merge. */
	readonly index: boolean;
	readonly repository: string;
}

/** Text the index takes as a file's content, in the encoding the file's own text has. */
export interface FileOverlayStagedText {
	readonly bom: boolean;
	readonly encoding: string;
	readonly text: string;
}

/** What a shown stash's title offers. */
export type FileOverlayStashCommand = 'apply' | 'drop';

/** The session that Git's facts of a tab are read through. */
export interface FileOverlayGitReader {
	/** Whether no session shows the tab's repository, so that nothing can read it. */
	readonly gone: boolean;
	/**
	 * The terminal whose session it is, by its Presentation, or null for the Workspace's own; the last
	 * one's until another is found, and undefined before the first.
	 */
	readonly terminal: string | null | undefined;
}

/**
 * What Git tells of the file whose editor a tab shows, and does with it, as VS Code's Git serves an
 * editor: a file's tab offers Open Changes while its file has one. It goes through a session that
 * shows the repository of the file, which is looked for while anything follows it, so nothing is told
 * and nothing done until one is found. What changes the index says its failure in VS Code's words
 * itself.
 */
export interface FileOverlayFileGit {
	/**
	 * The change VS Code's Open Changes opens from a file's editor, the Changes group's before the
	 * staged one's; null while the file has none to compare, as an untracked file has none.
	 */
	change(resource: FileResource): FileTabChange | null;
	/** Where the repository that holds the file lists it; null while no session shows that. */
	file(resource: FileResource): FileOverlayFileChanges | null;
	/** Whether the file is a link, which VS Code's Git gives its Quick Diff no versions for. */
	isLink(resource: FileResource, signal: AbortSignal): Promise<boolean>;
	/**
	 * The versions Quick Diff compares the file's text with, as the rows tell it; null while no session
	 * shows its repository and until its rows are read.
	 */
	quickDiff(resource: FileResource): FileOverlayQuickDiffVersions | null;
	/** The session it goes through, the same object until it changes. */
	reader(): FileOverlayGitReader;
	/**
	 * Stage Changes for one file, as VS Code's runs on the file of an editor. It marks its Action
	 * committed itself, once the person has answered what it asks about a merge conflict.
	 */
	stage(
		resource: FileResource,
		context: Pick<ActionExecutionContext, 'markCommitted' | 'signal'>,
	): Promise<ActionResult<void>>;
	/** Takes `content` as the file's in the index, as staging or unstaging a selection does. */
	stageText(
		resource: FileResource,
		content: FileOverlayStagedText,
		signal: AbortSignal,
	): Promise<ActionResult<void>>;
	/** Calls `listener` after any change; the returned function stops following. */
	subscribe(listener: () => void): () => void;
	/** Unstage Changes for one file, as VS Code's runs on the file of an editor. */
	unstage(resource: FileResource, signal: AbortSignal): Promise<ActionResult<void>>;
}

/**
 * Source Control as the overlay's tabs follow it: each tab has the Git of its own repository, whichever
 * session the File Bar shows, and that session's place. The rows are read while anything follows them.
 */
export interface FileOverlayChanges {
	/**
	 * Git for the file whose editor a tab shows: one object for as long as the tab shows it. Null for a
	 * tab without one.
	 */
	git(tab: Pick<FileTab, 'input' | 'machine' | 'terminal'>): FileOverlayFileGit | null;
	/**
	 * The changes of the repository that a tab lists: one object for as long as the tab lists it. Null
	 * for a tab that lists none.
	 */
	list(tab: Pick<FileTab, 'input' | 'machine' | 'terminal'>): FileOverlayListChanges | null;
	/** Where the Workspace's files are, as the File Bar's session last told; null before it has. */
	place(): FileOverlayPlace | null;
	/** Calls `listener` after any change of that session; the returned function stops following. */
	subscribe(listener: () => void): () => void;
}

/**
 * Source Control's changes in the repository a tab lists a group, a commit or a stash of, as VS Code's
 * multi-diff follows an SCM group. They are read, and changed, through a session that shows the
 * repository, which is looked for while anything follows them, so each list is null until one is
 * found and has read it.
 */
export interface FileOverlayListChanges extends Pick<
	FileOverlayFileGit,
	'reader' | 'stage' | 'subscribe' | 'unstage'
> {
	/**
	 * Applies or drops a stash, as the buttons of VS Code's stash editor do, and calls `close` where
	 * they close it: before its changes come back, and after it was dropped, which asks first. Nothing
	 * happens to a stash that is gone. It marks its Action committed itself.
	 */
	changeStash(
		command: FileOverlayStashCommand,
		stash: FileTabStashDiff,
		context: Pick<ActionExecutionContext, 'markCommitted' | 'signal'>,
		close: () => void,
	): Promise<ActionResult<void>>;
	/** A commit's changes from its parent, or from nothing without one, in Git's order. */
	commit(
		repository: string,
		commit: string,
		parent: string | null,
	): readonly FileOverlayChange[] | null;
	/** A group's changes. */
	group(
		repository: string,
		group: 'index' | 'merge' | 'workingTree',
	): readonly FileOverlayChange[] | null;
	/** Where that session's files are; null while none is found. */
	place(): FileOverlayPlace | null;
	/** A stash's changes from the commit it was made on, then the untracked files it holds. */
	stash(stash: FileTabStashDiff): readonly FileOverlayChange[] | null;
}

/** How Git decorates a file's tab, or a file or folder a breadcrumb lists. */
export interface FileOverlayGitDecoration {
	/** Whether a dot, which stands for changes below a folder, takes the letter's place. */
	readonly below: boolean;
	/** The color of the name and letter: one of VS Code's `gitDecoration` colors, or null for none. */
	readonly color:
		| null
		| 'added'
		| 'conflicting'
		| 'deleted'
		| 'ignored'
		| 'modified'
		| 'renamed'
		| 'stage-deleted'
		| 'stage-modified'
		| 'submodule'
		| 'untracked';
	/** The letters, joined; empty for a file Git ignores, and with the dot. */
	readonly letter: string;
	/** What the letters or the dot stand for; empty for a file Git ignores. */
	readonly tooltip: string;
}

/**
 * Git's decorations of the Workspace's files, which the tabs of those files show as VS Code's tabs
 * do. The status behind them is read while any tab follows it.
 */
export interface FileOverlayGitDecorations {
	/** A file's decoration now, or a folder's, which changes below it color too; null without one. */
	readonly decorationOf: (path: string, folder?: boolean) => FileOverlayGitDecoration | null;
	/** Says that the path shows until the returned call, so Git is asked whether it ignores it. */
	readonly show: (path: string) => () => void;
	/** Calls `listener` after any change; the returned function stops following. */
	readonly subscribe: (listener: () => void) => () => void;
	/** Counts the changes. */
	readonly version: () => number;
}

/**
 * The Search view's replacements in the shown Workspace's files, which a replace preview shows
 * beside the file, as VS Code's replace preview follows the search model.
 */
export interface FileOverlayReplacePreviews {
	/** The file's text with the replacements the Search view would make in it now; null for none. */
	replaced(key: string, text: string): string | null;
	/** Calls `listener` after any change; the returned function stops following. */
	subscribe(listener: () => void): () => void;
}

/** The folders of the Workspace's machine, inside the Workspace and out, while a breadcrumb lists them. */
export interface FileOverlayFolders {
	/** Ends the listing; ending it again does nothing. */
	close(): void;
	/** All of a folder's entries. */
	list(path: string, signal: AbortSignal): Promise<FileResult<readonly FileEntry[]>>;
}

/** What breadcrumbs, the path over the active tab's content, need of the Workbench around them. */
export interface FileOverlayBreadcrumbs {
	/** Whether they show. */
	readonly enabled: boolean;
	/** Opens a file picked in a breadcrumb's folder, and gives it the keys. */
	readonly openFile: (path: string, options: { readonly preview: boolean }) => void;
	/** Starts to list folders, for the one a breadcrumb opens. */
	readonly openFolders: (signal: AbortSignal) => Promise<FileResult<FileOverlayFolders>>;
}

/** The images of a folder, of which the active tab shows one. */
export interface FileOverlayFolderImages {
	/** In the Explorer's order, with the shown one among them. */
	readonly files: readonly FileResource[];
	/** Shows one of them in the image preview, in the preview tab, and leaves the keys where they are. */
	readonly show: (file: FileResource) => void;
}

/** Reads the images beside a file of the active tab; null where the folder cannot be read. */
export type FileOverlayListFolderImages = (
	path: string,
	signal: AbortSignal,
) => Promise<FileOverlayFolderImages | null>;

/** The keys bound to the overlay's Actions, each absent while nothing binds it. */
export interface FileOverlayShortcutLabels {
	readonly closeOverlay: string | undefined;
	readonly toggleFull: string | undefined;
}

/** The text editor the info row is about, a diff's right side, as blame reads its current line. */
export interface FileOverlayBlamedEditor {
	readonly handle: Pick<CodeEditorTextHandle, 'lineChanges' | 'status' | 'subscribeStatus'>;
	/** The version of a file the editor shows. */
	readonly side: FileChangeSide;
}

/** Renders what Git's blame says of the current line of an editor that a tab shows. */
export type FileOverlayRenderBlame = (
	editor: FileOverlayBlamedEditor,
	tab: Pick<FileTab, 'input' | 'machine' | 'terminal'>,
) => ReactNode;

/** The graph of a repository's history, as the tab that shows it asks the Workbench for it. */
export interface FileOverlayGitGraphView {
	/** Receives how the graph takes the keys its tab is given, and null once it cannot. */
	readonly onFocus: (take: (() => void) | null) => void;
	/** The repository's toplevel path. */
	readonly repository: string;
	/** The tab, for as long as which the graph stays as the person left it. */
	readonly tab: Pick<FileTab, 'id' | 'input' | 'machine' | 'terminal'>;
}

/** Renders the graph of a repository's history that a tab shows. */
export type FileOverlayRenderGitGraph = (view: FileOverlayGitGraphView) => ReactNode;

/** A Panel of the shown Workspace that shows a file content, into which the overlay draws its view. */
export interface FileOverlayPanelView {
	/**
	 * The Action scope the view's content registers its Actions in, under the Workbench's and apart
	 * from every other view's.
	 */
	readonly actionScopeId: string;
	/** The content, which names the view across renders. */
	readonly contentId: string;
	readonly element: HTMLElement;
	/**
	 * The place in the Panel's title bar for the content's own title actions, as VS Code's editors add
	 * theirs to the editor title; null while there is none.
	 */
	readonly titleActions: HTMLElement | null;
	/** How many buttons that place has room for; absent, it has room for them all. */
	readonly titleActionsMost?: number | undefined;
	/**
	 * Takes the rows of the content's More Actions into the menu that place has of its own, null while
	 * there are none, so it shows one menu; absent where it has none, and they get their own.
	 */
	readonly offerTitleMenu?: ((rows: ReactNode) => void) | undefined;
	/** The content's title, which a view this Client cannot read shows. */
	readonly label: string;
	/** The tab that shows the content; null for a content whose `editor` text this Client cannot read. */
	readonly tabId: string | null;
	/** Another window holds unsaved changes to the content, so this view only shows it. */
	readonly heldElsewhere: boolean;
}

/** Where the overlay shows in a floating frame of its own, over the terminal area. */
export interface FileOverlayFrameLayout {
	readonly kind: 'frame';
	/** Keeps where a drag left picture-in-picture, which every Workspace's overlay shares. */
	readonly movePip: (position: FloatingFramePipPosition) => void;
	/** Where a resize left the open overlay; null opens it inside the terminal area. */
	readonly openInsets: FloatingFrameInsets | null;
	/** Where picture-in-picture shows; null places it at the terminal area's top right. */
	readonly pipPosition: FloatingFramePipPosition | null;
	/** How large picture-in-picture shows; null lets the terminal area's size decide. */
	readonly pipSize: FloatingFramePipSize | null;
	readonly regions: FloatingFrameRegionElements;
	/** Keeps where a resize left the open overlay, which every Workspace's overlay shares. */
	readonly resizeOpen: (insets: FloatingFrameInsets | null) => void;
	/** Keeps where and how large a resize left picture-in-picture, which every Workspace's overlay shares. */
	readonly resizePip: (position: FloatingFramePipPosition, size: FloatingFramePipSize) => void;
	/**
	 * Takes drops on the scrim, which covers the current terminal, as a drop on that terminal; null
	 * where nothing drops there.
	 */
	readonly scrimDrop: PointerDropTarget | null;
	/**
	 * Whether the File Bar shows over the terminal area rather than docked, where it covers the
	 * overlay; showing it there shrinks the overlay, so it covers picture-in-picture where they meet.
	 */
	readonly underFileBar: boolean;
}

/** The places of the overlay's own views in a floating window; each null until the window shows it. */
export interface FileOverlayWindowSlots {
	/**
	 * Hears the element of the active tab's content itself, between its breadcrumbs and its info row,
	 * as it comes and goes: what the window's picture shows of the views while it is shrunk.
	 */
	readonly attachView: (view: HTMLElement | null) => void;
	/** Where the active tab's content shows, below the window's row or its title. */
	readonly content: HTMLElement | null;
	/** How many views the window holds, those of its Area included. */
	readonly count: number;
	/** The title of picture-in-picture. */
	readonly pipTitle: HTMLElement | null;
	/** Where the title actions of what the window shows stand. */
	readonly titleActions: HTMLElement | null;
	/** How many buttons that place has room for. */
	readonly titleActionsMost: number;
}

/**
 * Where Panels show the Workspace's files, as an authority that serves the Area commands lays them
 * out: the overlay then draws the view of each such Panel, and what the views this window alone holds
 * show in the Workspace's floating window, whose row has their Tabs among those of its Area.
 */
export interface FileOverlayWindowLayout {
	/** Whether the window shows the overlay's own views, rather than a Tab of its Area. */
	readonly front: boolean;
	readonly kind: 'window';
	readonly panelViews: readonly FileOverlayPanelView[];
	readonly slots: FileOverlayWindowSlots;
}

/** What the Workbench tells the shown Workspace's overlay. */
export interface FileOverlayHostProps {
	readonly breadcrumbs: FileOverlayBreadcrumbs;
	/** Source Control's changes, from the File Bar's chunk; null until it loads a session's. */
	readonly changes: FileOverlayChanges | null;
	readonly commands: FileOverlayCommands;
	/** The content behind the shown Workspace's tabs; null where no file session serves it. */
	readonly contents: FileTabContents | null;
	/** Applies an event to the shown overlay and runs the effects it returns. */
	readonly dispatch: (event: FileOverlayEvent) => void;
	readonly editor: FileOverlayEditorHost;
	/** Changes how diffs show, which every Workspace's overlay shares, and keeps it. */
	readonly changeDiffView: (change: Partial<FileOverlayDiffView>) => void;
	/** How diffs show. */
	readonly diffView: FileOverlayDiffView;
	/** Gives the keys to the current terminal, as Esc in picture-in-picture does. */
	readonly focusTerminal: () => void;
	/** Git's decorations of files, from the File Bar's chunk; null until it loads a session's. */
	readonly gitDecorations: FileOverlayGitDecorations | null;
	/** Takes files dropped on the overlay's frame, which open in it; null where nothing drops there. */
	readonly frameDrop: FileOverlayFrameDrop | null;
	readonly layout: FileOverlayFrameLayout | FileOverlayWindowLayout;
	/** The platform whose pointer and key conventions the overlay follows. */
	readonly platform: KeyboardShortcutPlatform;
	/** Reads the images beside the one the active tab shows, which the image preview steps through. */
	readonly listFolderImages: FileOverlayListFolderImages;
	/** Receives how the Workbench gives the keys to the overlay. */
	readonly ref?: Ref<FileOverlayHandle> | undefined;
	/** Git's blame, which the info row starts with; null until the File Bar serves a session. */
	readonly renderBlame: FileOverlayRenderBlame | null;
	/** The graphs that tabs show; null until the File Bar serves a session. */
	readonly renderGitGraph: FileOverlayRenderGitGraph | null;
	/** The Search view's replacements, which replace previews show; null without the File Bar's. */
	readonly replacePreviews: FileOverlayReplacePreviews | null;
	/**
	 * Gives the keys back as the overlay closes with them: to the control that last brought it up, if
	 * that control still shows, else to the current terminal.
	 */
	readonly returnFocus: () => void;
	readonly shortcutLabels: FileOverlayShortcutLabels;
	/** The shown Workspace's overlay. */
	readonly store: FileOverlayStore;
	/** The shown Workspace, which the overlay's open Action names. */
	readonly workspaceId: string;
}

/** How the person answers a save question: Save or Save All, Don't Save, or Cancel. */
export type FileSaveDecision = 'cancel' | 'discard' | 'save';

/** VS Code's save question about files with unsaved edits, as a close or a quit asks it. */
export interface FileSaveQuestionProps {
	/** The files the question names, each by its name; kept while it fades out. */
	readonly files: readonly { readonly id: string; readonly name: string }[];
	/**
	 * Gives the keys where they go as the question closes, unless they moved on meanwhile; by default
	 * back where they came from.
	 */
	readonly finalFocus?: (() => false) | undefined;
	/** What it says besides what not saving loses, such as why some of the files could not be saved. */
	readonly notes?: readonly string[] | undefined;
	/** Hears the person's answer; Esc and a press outside cancel. */
	readonly onDecide: (decision: FileSaveDecision) => void;
	readonly open: boolean;
}

/** What the overlay's chunk gives the Workbench, which decides whose overlay shows. */
export interface FileOverlayModule {
	/** The shown Workspace's overlay, placed in the Workbench root over its layout. */
	readonly FileOverlayHost: ComponentType<FileOverlayHostProps>;
	/** The save question a Desktop quit asks about every Workspace's unsaved files. */
	readonly FileSaveQuestion: ComponentType<FileSaveQuestionProps>;
}
