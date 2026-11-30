/** The system whose file manager Desktop opens, which names VS Code's Reveal in OS command. */
type DesktopFileHostSystem = 'linux' | 'macos' | 'windows';

/** What Desktop does with this computer's own files that no Worker can, as VS Code's native host does. */
export interface DesktopLocalFileHost {
	readonly system: DesktopFileHostSystem;
	/** Shows the file or folder at a path on this computer selected in the system's file manager. */
	reveal(path: string): void;
	/**
	 * Shows the system's Save As dialog, starting at a path on this computer, and answers the path the
	 * person chose, or null when they cancelled it or another dialog was open.
	 */
	saveAs(defaultPath: string): Promise<string | null>;
}

/**
 * Desktop's quit, and a close of its window that would end the document, which ask the File Bar
 * first while it says it holds unsaved edits, as VS Code asks before it quits.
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
	/** Desktop's quit, which asks about unsaved edits whichever machine's files they are. */
	readonly quit: DesktopQuitGuard;
}
