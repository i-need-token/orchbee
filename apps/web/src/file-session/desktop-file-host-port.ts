import type { FileError } from './file-error';
import type { FileExportTarget } from './file-transfer-port';

/** The system whose file manager Desktop opens, which names VS Code's Reveal in OS command. */
type DesktopFileHostSystem = 'linux' | 'macos' | 'windows';

/** What Desktop does with this computer's own files that no Worker can, as VS Code's native host does. */
export interface DesktopLocalFileHost {
	readonly system: DesktopFileHostSystem;
	/**
	 * Where the files of the drop or the paste being handled are on this computer, in its order, empty
	 * for one that is nowhere on disk; null when Desktop does not tell. Call it while the event runs.
	 */
	arrivingPaths(): Promise<readonly string[] | null>;
	/** Shows the file or folder at a path on this computer selected in the system's file manager. */
	reveal(path: string): void;
	/**
	 * Shows the system's Save As dialog, starting at a path on this computer, and answers the path the
	 * person chose, or null when they cancelled it or another dialog was open.
	 */
	saveAs(defaultPath: string): Promise<string | null>;
}

/** Unsaved edits of one file, as JSON that only the File Bar reads, and the Workspace they are of. */
export interface DesktopHeldEdit {
	readonly edit: unknown;
	/** What a question about the edits calls them. */
	readonly name: string;
	readonly workspaceId: string;
	/** What the Workspace is called, which may be gone once the edits show again. */
	readonly workspaceName: string;
}

/** Unsaved edits that wait for a File Bar of a machine the window does not show, null for this computer. */
export interface DesktopHeldElsewhere {
	readonly edits: readonly DesktopHeldEdit[];
	readonly machine: string | null;
}

/**
 * Unsaved edits that outlive the File Bar that shows them, as VS Code's hot exit keeps them over a
 * reload of its window: what one held as it went waits for the next, in this document or, through
 * Desktop's memory alone, in the window's next one.
 */
export interface DesktopHeldEdits {
	/** Gives up the edits that wait for a machine. */
	drop(machine: string | null): void;
	/** The edits that wait for the machines the window does not show. */
	elsewhere(): readonly DesktopHeldElsewhere[];
	/**
	 * Takes what reads the unsaved edits a File Bar shows, which the document leaves as it ends;
	 * returns what withdraws it, after which what it read last waits for the next File Bar.
	 */
	hold(read: () => readonly DesktopHeldEdit[]): () => void;
	/**
	 * The person chose not to save what waits for the machines the window does not show, so the document
	 * leaves none of it as it ends.
	 */
	letGoElsewhere(): void;
	/** Hears that edits arrived or went. */
	subscribe(listener: () => void): () => void;
	/** Takes the edits that wait for a Workspace, once, for the File Bar that shows them from now on. */
	take(workspaceId: string): readonly unknown[];
	/** The Workspaces that edits wait for, with what each was called. */
	waiting(): readonly Pick<DesktopHeldEdit, 'workspaceId' | 'workspaceName'>[];
}

/**
 * What the window leaves: the Session it shows, for another machine's, or everything, as the window or
 * its own Session goes and no machine is shown after it.
 */
export type DesktopLeaving = 'machine' | 'window';

/**
 * Desktop's quit, and a close of its window that would end the document, which ask the File Bar
 * first while it says it holds unsaved work, as VS Code asks before it quits; so does what leaves
 * the Session the window shows.
 */
export interface DesktopQuitGuard {
	/**
	 * Takes the question Desktop asks, which answers whether the quit may go ahead; returns what
	 * withdraws it. Without one, a quit goes ahead.
	 */
	answer(ask: (leaving: DesktopLeaving) => Promise<boolean>): () => void;
	/**
	 * Says whether the File Bar holds unsaved work now, unsaved edits or a file operation that runs,
	 * which decides whether Desktop asks.
	 */
	setUnsaved(unsaved: boolean): void;
}

/** An item of another machine on its way to the place on this computer the person chose for it. */
export interface DesktopFileDownload extends FileExportTarget {
	/** Ends a download that did not finish, and removes what it wrote. */
	cancel(): void;
	/** Puts an item that arrived whole in its place; null once it is there, or why it is not. */
	finish(): Promise<FileError | null>;
}

/** Saves files and folders of another machine to this computer, as VS Code's Download... does. */
export interface DesktopFileDownloads {
	/**
	 * Shows the system's save dialog for an item, starting at its name in the folder of the last
	 * download; null when the person cancelled it or another dialog was open.
	 */
	choose(dialog: {
		readonly button: string;
		readonly name: string;
		readonly title: string;
	}): Promise<DesktopFileDownload | null>;
}

/** What only Desktop does for the File Bar, as VS Code's native host service does for its window. */
export interface DesktopFileHostPort {
	/**
	 * Downloads to this computer, for a Workbench of another machine's Session; null in a Workbench of
	 * this computer's Session, whose files are already on it.
	 */
	readonly downloads: DesktopFileDownloads | null;
	/**
	 * This computer's file manager, for a Workbench of this computer's Session; null in a Workbench
	 * of another machine's Session, whose files are not on this computer.
	 */
	readonly local: DesktopLocalFileHost | null;
	/** Unsaved edits that wait for the File Bar of their Workspace, whichever machine's files they are. */
	readonly edits: DesktopHeldEdits;
	/** Brings the window to the front, as VS Code does once files drop on it from another window. */
	readonly focusWindow: () => void;
	/** Desktop's quit, which asks about unsaved work whichever machine's files it is in. */
	readonly quit: DesktopQuitGuard;
}
