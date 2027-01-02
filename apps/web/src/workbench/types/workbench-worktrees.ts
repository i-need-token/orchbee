import type { WorkbenchAgentStartProvider } from '@orchbee/workbench-client-protocol';

import type { WorkbenchPanelTerminal } from './workbench-focused-panel';
import type { WorkbenchRepositorySurvey } from './workbench-repositories';

/** One worktree of a Workspace whose folder holds those of several repositories. */
export interface WorkbenchWorktreeMember {
	/** The checked-out branch without `refs/heads/`, or null when HEAD is detached. */
	readonly branch: string | null;
	/** Its repository's name. */
	readonly name: string;
	readonly path: string;
}

/** The worktrees of a Workspace: its own directory, or those right in it. */
interface WorkbenchOwnWorktrees {
	/** The branch checked out in all of it without `refs/heads/`; null for none or several. */
	readonly branch: string | null;
	/** The worktrees, where the directory is the folder that holds them beside each other. */
	readonly members?: readonly WorkbenchWorktreeMember[] | undefined;
	/** The Workspace's own directory. */
	readonly path: string;
}

/** What a Workspace may remove as it closes. */
export interface WorkbenchWorktreeRemoval extends WorkbenchOwnWorktrees {
	/** Terminals that close with the Workspace. */
	readonly terminalCount: number;
}

/** What a Workspace left on disk as it closed: worktrees that no Workspace has any more. */
export interface WorkbenchLeftWorktrees extends WorkbenchOwnWorktrees {
	/** The name the Workspace had. */
	readonly name: string;
	/** Whether that name was given, so one made in its place keeps it, rather than its folder's. */
	readonly named: boolean;
	/** The Project it was in. */
	readonly projectId: string | null;
}

/** Files with uncommitted changes in a checkout, as Git counted them within its bounds. */
type WorkbenchWorktreeUncommitted =
	| { readonly kind: 'counted'; readonly changed: number; readonly untracked: number }
	/** More files than Git counts. */
	| { readonly kind: 'many' }
	/** Git could not list them, or not in time. */
	| { readonly kind: 'unknown' };

/** The branch checked out where a removal would delete the checkout. */
export interface WorkbenchWorktreeRemovalBranch {
	/** Without `refs/heads/`. */
	readonly name: string;
	/** The commit it named when Git read it; a deletion goes ahead only while it still names it. */
	readonly tip: string;
	/** What it was compared with, such as `main` or `origin/main`; null when Git found none. */
	readonly target: string | null;
	/** Whether the target, or the target's upstream, already holds its work. */
	readonly merged: boolean;
	/** Its commits that no other branch or remote branch holds; null when Git could not count. */
	readonly uniqueCommits: number | null;
	/**
	 * Whether it may be deleted with the checkout: no other checkout has it, and it is not what
	 * other branches merge into.
	 */
	readonly deletable: boolean;
}

/** What removing a Workspace's own checkout would discard, read when the person asks to remove it. */
export interface WorkbenchWorktreeRemovalFacts {
	/** Null when HEAD is detached. */
	readonly branch: WorkbenchWorktreeRemovalBranch | null;
	readonly uncommitted: WorkbenchWorktreeUncommitted;
}

/**
 * What became of the branch a removal was asked to delete. `moved`: it named another commit by then,
 * so it stayed; `unknown`: whether Git deleted it cannot be told.
 */
type WorkbenchWorktreeBranchOutcome = 'deleted' | 'failed' | 'moved' | 'unknown';

/**
 * What Git reported of the repositories in reach of a source. The authority keeps the latest one for
 * each source it read, the Workspace, one of its Panels or a folder, and a command acts on it.
 */
export interface WorkbenchWorktreeDiscovery {
	readonly removal: WorkbenchWorktreeRemoval | null;
	readonly survey: WorkbenchRepositorySurvey;
	readonly workspaceId: string;
}

/**
 * `stoppedRemoval` is the latest removal of this Workspace that stopped where it may continue,
 * whatever Git reports now; the menu's Close and Remove Worktree… continues it in place of a new
 * removal, as the TUI reopens a retained removal.
 */
export type WorkbenchWorktreeDiscoveryResult =
	| {
			readonly kind: 'discovered';
			readonly discovery: WorkbenchWorktreeDiscovery;
			readonly stoppedRemoval: WorkbenchWorktreeStoppedRemoval | null;
	  }
	/** `not-repository`: Git found no repository there, or does not trust its owner. */
	| {
			readonly kind: 'failed';
			readonly reason: 'not-repository' | 'unavailable';
			readonly stoppedRemoval: WorkbenchWorktreeStoppedRemoval | null;
	  };

/**
 * Why a Worktree command stopped, in terms a person can act on. `not-repository` and
 * `listing-unavailable` stop a command that reads Git first.
 */
export type WorkbenchWorktreeFailureCause =
	| 'launch-request-too-large'
	| 'branch-checked-out'
	| 'checkout-in-use'
	| 'checkout-not-found'
	| 'close-incomplete'
	| 'configuration-unavailable'
	| 'denied'
	| 'directory-in-use'
	| 'dirty'
	| 'folder-taken'
	| 'git'
	| 'git-failed'
	| 'internal'
	| 'listing-unavailable'
	| 'main-checkout'
	| 'not-repository'
	| 'not-submitted'
	| 'page-unsaved'
	| 'session-stopping'
	| 'source-changed'
	| 'unsupported'
	| 'worker-unavailable';

/** A removal that stopped where it may safely continue. */
export interface WorkbenchWorktreeStoppedRemoval {
	readonly cause: WorkbenchWorktreeFailureCause;
	/** The authority's handle for continuing it; it accepts only removals it reported as stopped. */
	readonly operationId: string;
}

/** A repository in which a creation makes its branch. */
interface WorkbenchWorktreeRepository {
	/** Where the new branch starts; absent for what the settings give. */
	readonly base?: string | undefined;
	/** A checkout of it, whose `HEAD` a base may mean. */
	readonly directory: string;
	/** Its main checkout. */
	readonly root: string;
}

/** What opening a branch that exists does, or making a new one. */
export type WorkbenchBranchOpening =
	/** Goes to the Workspace that has it. */
	| { readonly kind: 'enter'; readonly workspaceId: string }
	/** Opens its checkout, which is on disk. */
	| { readonly kind: 'open'; readonly path: string }
	/** Makes the worktrees it lacks, and opens them in one Workspace. */
	| {
			readonly branch: string;
			readonly kind: 'create';
			/** Some of its worktrees are there already, so it opens more than it makes. */
			readonly onDisk?: boolean | undefined;
			/** The exact folder, in place of the one that the settings give. */
			readonly path?: string | undefined;
			readonly repositories: readonly WorkbenchWorktreeRepository[];
			readonly together: boolean;
	  };

/** A branch to delete with its checkout, and the commit it named when the person was shown it. */
export interface WorkbenchWorktreeBranchDeletion {
	readonly branch: string;
	readonly tip: string;
}

/** One of several worktrees to delete, with its branch or without it. */
interface WorkbenchWorktreeMemberRemoval {
	readonly deleteBranch?: WorkbenchWorktreeBranchDeletion | undefined;
	readonly path: string;
}

/**
 * A command names the Workspace it comes from, beside which a new one lands, and where it acts on a
 * checkout, the one the person was shown. The authority refuses it as `source-changed` once its
 * latest discovery for that source no longer offers that checkout. A `panel` makes the source that
 * Panel's terminal rather than the Workspace's first terminal, and a `directory` that folder.
 */
export type WorkbenchWorktreeCommand =
	/**
	 * Checks `branch` out in a new worktree of each repository, all of them or none, and opens them in
	 * one Workspace, or in the one that has them already. A branch that exists is checked out as it
	 * is, and any other starts at its repository's base.
	 */
	| {
			/** The Agent the new Workspace's first terminal runs first; a reused Workspace starts nothing. */
			readonly agentStart?: WorkbenchAgentStartProvider | undefined;
			readonly branch: string;
			readonly kind: 'create';
			/** Some of its worktrees are there already, so the person is told that it opens. */
			readonly onDisk?: boolean | undefined;
			/**
			 * The exact folder: the one that holds the worktrees where they are made `together`, otherwise
			 * the worktree's own. Without it the Session's `worktrees.path` gives it.
			 */
			readonly path?: string | undefined;
			/** One of them, unless they are made `together`. */
			readonly repositories: readonly WorkbenchWorktreeRepository[];
			/** Each worktree lies in a folder they share, named after its repository. */
			readonly together: boolean;
			readonly workspaceId: string;
	  }
	/** Opens a checkout that a discovery lists in a Workspace, or goes to the one that stands there. */
	| {
			readonly directory?: string | undefined;
			readonly kind: 'open';
			readonly panel?: WorkbenchPanelTerminal | undefined;
			readonly path: string;
			readonly workspaceId: string;
	  }
	/**
	 * Closes the Workspace, then deletes its checkout, or where its folder holds several the `members`
	 * the person was shown. Git refuses a checkout with uncommitted changes unless `force` says the
	 * person was shown them, and a branch stays unless `deleteBranch` names it with the commit the
	 * person was shown. A page of the Workspace that asks before it is left stops it as `page-unsaved`
	 * unless `leaveConfirmed` says the person chose to leave it.
	 */
	| {
			readonly deleteBranch?: WorkbenchWorktreeBranchDeletion | undefined;
			readonly directory?: string | undefined;
			readonly force?: boolean | undefined;
			readonly kind: 'remove';
			readonly leaveConfirmed?: boolean | undefined;
			readonly members?: readonly WorkbenchWorktreeMemberRemoval[] | undefined;
			readonly path: string;
			readonly workspaceId: string;
	  }
	/**
	 * Deletes worktrees that no Workspace has, those a Workspace left as it closed: the one at `path`,
	 * or where that folder holds several the `members` the person was shown. A removal's rules on
	 * uncommitted changes and branches hold.
	 */
	| {
			readonly deleteBranch?: WorkbenchWorktreeBranchDeletion | undefined;
			readonly force?: boolean | undefined;
			readonly kind: 'delete';
			readonly members?: readonly WorkbenchWorktreeMemberRemoval[] | undefined;
			readonly path: string;
	  }
	| {
			readonly kind: 'resume';
			readonly operationId: string;
			readonly workspaceId?: string | undefined;
	  };

/** What a program has open in a checkout, which keeps the checkout from being deleted. */
export interface WorkbenchWorktreeInUse {
	/** The file or folder from the checkout down; null for the checkout's own folder. */
	readonly path: string | null;
	/** By the name the system gives it; null where the system names none. */
	readonly program: string | null;
}

export type WorkbenchWorktreeOutcome =
	| { readonly kind: 'opened'; readonly workspaceId: string }
	/** `branches` are those the removal was asked to delete, with what became of each. */
	| {
			readonly kind: 'removed';
			readonly branches: readonly {
				readonly branch: string;
				readonly outcome: WorkbenchWorktreeBranchOutcome;
			}[];
			/** Its folder held something else besides the worktrees, so it stayed. */
			readonly folderKept: boolean;
	  }
	| {
			readonly kind: 'failed';
			readonly cause: WorkbenchWorktreeFailureCause;
			/** With `branch-checked-out`, the checkout that has the branch; with `folder-taken`, the folder. */
			readonly path?: string;
			/** Why Git refused, in its own words; absent where it gave no reason. */
			readonly gitReason?: string;
			/** With `directory-in-use`, what is in use, where the Session says it. */
			readonly inUse?: WorkbenchWorktreeInUse;
			/** The repository it stopped at, where it has several. */
			readonly repository?: string;
			readonly resumable: WorkbenchWorktreeStoppedRemoval | null;
	  }
	/** The command may have taken effect, so it must not be repeated; the operation can be inspected. */
	| { readonly kind: 'unknown'; readonly operationId: string };

/** How many of a checkout's files an operation has written or deleted. */
export interface WorkbenchWorktreeFiles {
	readonly done: number;
	readonly total: number;
}

/** What a command found out while it runs. */
export interface WorkbenchWorktreeFinding {
	/** The files so far, while the operation writes or deletes them. */
	readonly files?: WorkbenchWorktreeFiles | null;
	/** The repository whose worktree is being made or removed, where there are several. */
	readonly repository?: string | null;
	/**
	 * The folder a Project that the Session may make for a creation or opening is named after: the
	 * repository's main checkout, or what holds those of several.
	 */
	readonly projectFolder?: string;
}

/** Git Worktrees for Workspaces, decided by the authority that owns the Workbench. */
export interface WorkbenchWorktrees {
	/**
	 * The repositories in reach whose branches hold `text`, for a list a person searches further than
	 * a discovery reached; null where the Session cannot say. Commands do not act on it.
	 */
	branches(
		workspaceId: string,
		text: string,
		panel?: WorkbenchPanelTerminal,
	): Promise<WorkbenchRepositorySurvey | null>;
	/**
	 * Finds the repositories in reach of where the Workspace's first terminal stands, and the others
	 * of its Project, or of where the terminal shown in `panel` stands, as the TUI's `Ctrl+B W` and
	 * `Ctrl+B O` read their focused Panel, or in `directory` alone.
	 */
	discover(
		workspaceId: string,
		panel?: WorkbenchPanelTerminal,
		directory?: string,
	): Promise<WorkbenchWorktreeDiscoveryResult>;
	/** What the latest discovery of the Workspace found; null before one did. */
	known(workspaceId: string): WorkbenchRepositorySurvey | null;
	/**
	 * Called as a Workspace is about to close: what it returns finds, once that has closed, what it
	 * left on disk; null where it left none, or where the Session deletes worktrees only with their
	 * Workspace.
	 */
	leftBy(workspaceId: string): () => Promise<WorkbenchLeftWorktrees | null>;
	/**
	 * What removing the Workspace's own checkout would discard, or that of the worktree at `checkout`
	 * in its folder, or for no Workspace that of the worktree there; null where the Session cannot
	 * say, where a removal asks without it and keeps the branch.
	 */
	removalFacts(
		workspaceId: string | null,
		checkout?: string,
	): Promise<WorkbenchWorktreeRemovalFacts | null>;
	/** The repositories in a folder a person adds to a creation; null where the Session cannot say. */
	repositoriesIn(directory: string): Promise<WorkbenchRepositorySurvey | null>;
	/** Reports what the command finds out as it goes, then settles with the operation. */
	run(
		command: WorkbenchWorktreeCommand,
		onFinding?: (finding: WorkbenchWorktreeFinding) => void,
	): Promise<WorkbenchWorktreeOutcome>;
}
