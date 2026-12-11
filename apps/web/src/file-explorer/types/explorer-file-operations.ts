import type { FilePathRules, FileSessionHold, FileUndoStack } from '../../file-session';

/** Files and folders a person cut or copied in an Explorer, which a paste in any Explorer reads. */
export interface ExplorerCopiedFiles {
	/** Cut, so a paste moves them; else copied. */
	readonly cut: boolean;
	/** The machine that holds them, where alone a paste can take them. */
	readonly machine: string;
	/**
	 * What the system clipboard holds for them, by which a paste tells whether anything else was
	 * copied since; null when it could not be put there.
	 */
	readonly mark: string | null;
	readonly paths: readonly string[];
	readonly rules: FilePathRules;
	readonly workspaceId: string;
}

/**
 * The window's Explorer clipboard, as VS Code's Explorer keeps the files it cut or copied for every
 * folder of its window: a cut dims its rows until a paste moves them or another cut or copy replaces
 * it.
 */
export interface ExplorerFileClipboard {
	get(): ExplorerCopiedFiles | null;
	set(files: ExplorerCopiedFiles | null): void;
	/** Hears every change; bound. */
	readonly subscribe: (listener: () => void) => () => void;
}

/** A file or folder the Explorer moved or renamed, by its path before and after. */
export interface ExplorerMovedFile {
	readonly from: string;
	/** What it did to an item that stood where it went. */
	readonly replaced?: 'merge' | 'replace' | undefined;
	readonly to: string;
}

/**
 * A Workspace's file overlay tabs as the Explorer's operations reach them, as VS Code's editors
 * follow the files its Explorer moves and deletes.
 */
/** A Workspace's tabs of the files on the machine a change was made on, where alone a path names them. */
interface ExplorerFileTabs {
	/**
	 * Closes the tabs of files at or below deleted paths, dropping their unsaved edits, as VS Code
	 * reverts and closes the editors of the files deleted from within it.
	 */
	deleted(
		workspaceId: string,
		machine: string,
		paths: readonly string[],
		rules: FilePathRules,
	): void;
	/**
	 * Moves the tabs of files at or below moved paths to their new paths, keeping unsaved edits. The
	 * tabs of what a move replaced drop theirs, as VS Code reverts them, and those whose place a moved
	 * tab takes close.
	 */
	moved(
		workspaceId: string,
		machine: string,
		moves: readonly ExplorerMovedFile[],
		rules: FilePathRules,
	): void;
	/** The files at or below these paths whose tabs hold unsaved edits. */
	unsaved(
		workspaceId: string,
		machine: string,
		paths: readonly string[],
		rules: FilePathRules,
	): readonly string[];
}

/** What the Explorer's file operations share with the rest of the window. */
export interface ExplorerFileOperations {
	/**
	 * Says that an operation runs in a Workspace, by what an undo would call it, until the returned
	 * function runs; what would end it asks the person first.
	 */
	begin(workspaceId: string, label: string): () => void;
	readonly clipboard: ExplorerFileClipboard;
	/** Brings the window to the front, as VS Code does before it copies in files dropped on it. */
	readonly focusWindow: () => void;
	/**
	 * Holds the session of a Workspace's files, or with `terminal` of that terminal's, as an undo or a
	 * redo does while it runs: the session the change was made in may have closed since, and the next
	 * one of the same files carries the requests. Null while the window reaches no files.
	 */
	hold(workspaceId: string, terminal: string | null): FileSessionHold | null;
	readonly tabs: ExplorerFileTabs;
	/** A Workspace's undo stack for its files, which lives while the Workspace does. */
	undo(workspaceId: string): FileUndoStack;
}
