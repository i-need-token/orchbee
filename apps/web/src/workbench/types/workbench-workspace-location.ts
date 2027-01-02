/** What Git reported for the directory a Workspace's location names. */
export interface WorkbenchWorkspaceGit {
	/**
	 * The checked-out branch, or null when HEAD is detached or the directory is no repository. Of
	 * several repositories it is the one they share, and the other facts are their sums.
	 */
	readonly branch: string | null;
	/** Commits to push and to pull against the branch's upstream, or null without one. */
	readonly divergence: { readonly ahead: number; readonly behind: number } | null;
	/**
	 * The lines the checkout's uncommitted changes add and remove: staged and unstaged changes to
	 * tracked files, and untracked files that are not ignored. Null while unknown, which shows
	 * nothing, never zero.
	 */
	readonly changes: { readonly added: number; readonly removed: number } | null;
	/** The worktrees in the directory, where it holds those of several repositories. */
	readonly repositories?:
		| readonly { readonly branch: string | null; readonly name: string }[]
		| undefined;
}

/** Where a Workspace stands, as its sidebar row shows it. */
export interface WorkbenchWorkspaceLocation {
	/**
	 * The first terminal's directory, otherwise the Workspace's own, with a local home folder shortened
	 * to `~`; null when neither is known.
	 */
	readonly folder: string | null;
	/** Null until Git answers for that directory. */
	readonly git: WorkbenchWorkspaceGit | null;
	/**
	 * The name the row keeps after its directory moved, until Git answers for the new one, so the row
	 * changes once; null shows the Workspace's own name.
	 */
	readonly heldName: string | null;
}

/** The locations of the Workspaces a Client shows, observed only while someone subscribes. */
export interface WorkbenchWorkspaceLocationSource {
	/** The latest locations by Workspace ID; the same object until one changes. */
	getSnapshot(): ReadonlyMap<string, WorkbenchWorkspaceLocation>;
	/** Whether someone subscribes; otherwise the latest locations are what the last one left. */
	isObserved(): boolean;
	/**
	 * A folder as the locations write theirs, with a local home folder shortened to `~`; absent where
	 * the host knows no home folder.
	 */
	readonly shortenFolder?: ((folder: string) => string) | undefined;
	subscribe(listener: () => void): () => void;
}
