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
	readonly workspaceId: string;
}

/**
 * Unsaved edits that outlive the File Bar that shows them, as VS Code's hot exit keeps them over a
 * reload of its window: what one held as it went waits for the next, in this document or, through
 * Desktop's memory alone, in the window's next one.
 */
export interface DesktopHeldEdits {
	/** Whether edits wait for a Workspace. */
	has(workspaceId: string): boolean;
	/**
	 * Takes what reads the unsaved edits a File Bar shows, which the document leaves as it ends;
	 * returns what withdraws it, after which what it read last waits for the next File Bar.
	 */
	hold(read: () => readonly DesktopHeldEdit[]): () => void;
	/** Hears that edits arrived. */
	subscribe(listener: () => void): () => void;
	/** Takes the edits that wait for a Workspace, once, for the File Bar that shows them from now on. */
	take(workspaceId: string): readonly unknown[];
}

/**
 * Desktop's quit, and a close of its window that would end the document, which ask the File Bar
 * first while it says it holds unsaved edits, as VS Code asks before it quits; so does what leaves
 * the Session the window shows.
 */
export interface DesktopQuitGuard {
	/**
	 * Takes the question Desktop asks, which answers whether the quit may go ahead; returns what
	 * withdraws it. Without one, a quit goes ahead.
	 */
	answer(ask: () => Promise<boolean>): () => void;
	/** Says whether the File Bar holds unsaved edits now, which decides whether Desktop asks. */
	setUnsaved(unsaved: boolean): void;
}

/** What only Desktop does for the File Bar, as VS Code's native host service does for its window. */
export interface DesktopFileHostPort {
	/**
	 * This computer's file manager, for a Workbench of this computer's Session; null in a Workbench
	 * of another machine's Session, whose files are not on this computer.
	 */
	readonly local: DesktopLocalFileHost | null;
	/** Unsaved edits that wait for the File Bar of their Workspace, whichever machine's files they are. */
	readonly edits: DesktopHeldEdits;
	/** Desktop's quit, which asks about unsaved edits whichever machine's files they are. */
	readonly quit: DesktopQuitGuard;
}
