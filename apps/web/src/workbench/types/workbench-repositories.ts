/** A checkout of a repository in reach. */
export interface WorkbenchRepositoryCheckout {
	/** The checked-out branch without `refs/heads/`, or null when HEAD is detached. */
	readonly branch: string | null;
	/** Whether it is a worktree beside the repository's main checkout. */
	readonly linked: boolean;
	/** Git still lists it, but its folder is gone. */
	readonly missing: boolean;
	readonly path: string;
	/**
	 * The Workspaces that stand in it, or in the folder that holds it beside the worktrees of other
	 * repositories.
	 */
	readonly workspaces: readonly { readonly workspaceId: string }[];
}

interface WorkbenchRepositoryBranch {
	/** When its last commit was made, in seconds since 1970. */
	readonly committedAt: number;
	/** Whether the repository itself has it, rather than only a remote. */
	readonly local: boolean;
	/** Without the remote's name. */
	readonly name: string;
	readonly remote: string | null;
}

/** A repository in reach of where a person stands. */
export interface WorkbenchRepository {
	/** What a new branch starts at where nobody names it; null where the Session does not say. */
	readonly base: string | null;
	/** The newest first. */
	readonly branches: readonly WorkbenchRepositoryBranch[];
	readonly checkouts: readonly WorkbenchRepositoryCheckout[];
	/** The folder of its Git database, which tells it from every other repository. */
	readonly commonDirectory: string;
	/** The checkout a new branch is made from: where one stands, else its main one. */
	readonly directory: string;
	/** It has more such branches than these. */
	readonly moreBranches: boolean;
	readonly name: string;
	/** Its main checkout. */
	readonly root: string;
	/** Whether the person stands in it or right above it, rather than others of the Project only. */
	readonly stoodIn: boolean;
}

/** The repositories in reach of where a person stands, those they stand in first. */
export interface WorkbenchRepositorySurvey {
	/** What stands for the repository in the location of worktrees that share a folder. */
	readonly groupName: string | null;
	readonly repositories: readonly WorkbenchRepository[];
	/** Where the person stands. */
	readonly source: string;
	/** Whether the Session makes, opens and removes the worktrees of several repositories at once. */
	readonly together: boolean;
}
