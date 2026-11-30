/** The system whose file manager Desktop opens, which names VS Code's Reveal in OS command. */
type DesktopFileHostSystem = 'linux' | 'macos' | 'windows';

/** What Desktop does with this computer's own files that no Worker can, as VS Code's native host does. */
export interface DesktopLocalFileHost {
	readonly system: DesktopFileHostSystem;
	/** Shows the file or folder at a path on this computer selected in the system's file manager. */
	reveal(path: string): void;
}

/** What only Desktop does for the File Bar, as VS Code's native host service does for its window. */
export interface DesktopFileHostPort {
	/**
	 * This computer's file manager, for a Workbench of this computer's Session; null in a Workbench
	 * of another machine's Session, whose files are not on this computer.
	 */
	readonly local: DesktopLocalFileHost | null;
}
