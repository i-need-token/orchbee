import type { FileError } from './file-error';
import type { FileExportTarget } from './file-transfer-port';

/** The system whose file manager Desktop opens, which names VS Code's Reveal in OS command. */
type DesktopFileHostSystem = 'linux' | 'macos' | 'windows';

/** A file the person picked on this computer, with a small picture of an image. */
interface DesktopPickedFile {
	readonly path: string;
	readonly name: string;
	/** A small square picture of an image, as a PNG `data:` URL; null for any other file. */
	readonly image: string | null;
}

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
	/**
	 * Shows the system's dialog for opening files, starting in a folder on this computer where one is
	 * given, for the person to pick any number of files; answers those picked, or null when they
	 * picked none or another dialog was open.
	 */
	openFiles(folder: string | null): Promise<readonly DesktopPickedFile[] | null>;
}

/** Unsaved edits of one file, as JSON that only the File Bar reads, and the Workspace they are of. */
export interface DesktopHeldEdit {
	readonly edit: unknown;
	/**
	 * The machine that holds the file, as the Server names it, `local` for this computer; the edits
	 * show again in their Workspace only while its files are there.
	 */
	readonly machine: string;
	/** What a question about the edits calls them. */
	readonly name: string;
	readonly workspaceId: string;
	/** What the Workspace is called, which may be gone once the edits show again. */
	readonly workspaceName: string;
}

/**
 * Unsaved edits that outlive the File Bar that shows them, as VS Code's hot exit keeps them over a
 * reload of its window: what one held as it went waits for the next, in this document or, through
 * Desktop's memory alone, in the window's next one.
 */
export interface DesktopHeldEdits {
	/**
	 * Takes what reads the unsaved edits a File Bar shows, which the document leaves as it ends;
	 * returns what withdraws it, after which what it read last waits for the next File Bar.
	 */
	hold(read: () => readonly DesktopHeldEdit[]): () => void;
	/** Hears that edits arrived or went. */
	subscribe(listener: () => void): () => void;
	/**
	 * Takes the edits that wait for a Workspace's files on a machine, once, for the File Bar that shows
	 * them from now on.
	 */
	take(workspaceId: string, machine: string): readonly unknown[];
	/** The Workspaces that edits wait for, with the machine of their files and what each was called. */
	waiting(): readonly Pick<DesktopHeldEdit, 'machine' | 'workspaceId' | 'workspaceName'>[];
}

/** What a question about leaving the window's document asks about. */
export interface DesktopLeaveQuestion {
	/** The web pages that asked before they were left, by content, which it names. */
	readonly pages: readonly string[];
	/** Whether it asks about the File Bar's running file operations and unsaved files too. */
	readonly work: boolean;
}

/**
 * Desktop's quit, and a close of its window that would end the document, which ask the File Bar
 * first while it says it holds unsaved work, or a web page asked before it was left, as VS Code asks
 * before it quits.
 */
export interface DesktopQuitGuard {
	/**
	 * Takes the question Desktop asks, which answers whether the quit may go ahead; returns what
	 * withdraws it. Without one, a quit goes ahead.
	 */
	answer(ask: (question: DesktopLeaveQuestion) => Promise<boolean>): () => void;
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

/** A key and the modifiers held with it, by its place on the keyboard as `KeyboardEvent.code` names it. */
export interface DesktopFrameKey {
	readonly alt: boolean;
	readonly code: string;
	readonly control: boolean;
	readonly meta: boolean;
	readonly shift: boolean;
}

/** What only Desktop does for the File Bar, as VS Code's native host service does for its window. */
export interface DesktopFileHostPort {
	/**
	 * Downloads to this computer, for the files of a Workspace that runs on another machine, as all of
	 * another machine's Session's do.
	 */
	readonly downloads: DesktopFileDownloads;
	/** This computer's file manager, for the files of a Workspace that runs on this computer. */
	readonly local: DesktopLocalFileHost;
	/** Unsaved edits that wait for the File Bar of their Workspace, whichever machine's files they are. */
	readonly edits: DesktopHeldEdits;
	/** Brings the window to the front, as VS Code does once files drop on it from another window. */
	readonly focusWindow: () => void;
	/**
	 * Names the keys the page keeps while a frame of its own has the keyboard, which the page does not
	 * hear: Desktop takes them from the frame, and they come back as pressed on its element.
	 */
	readonly keepFrameKeys: (keys: readonly DesktopFrameKey[]) => void;
	/** Desktop's quit, which asks about unsaved work whichever machine's files it is in. */
	readonly quit: DesktopQuitGuard;
}
