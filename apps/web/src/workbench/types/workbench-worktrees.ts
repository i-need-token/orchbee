import type { WorkbenchAgentStartProvider } from '@orchbee/workbench-client-protocol';

import type { WorkbenchPanelTerminal } from './workbench-focused-panel';

/** One Git checkout a Workspace can open, other than the one it stands in. */
interface WorkbenchWorktreeCheckout {
	/** The checked-out branch without `refs/heads/`, or null when HEAD is detached. */
	readonly branch: string | null;
	readonly path: string;
	/** Whether a Workspace already stands in the checkout, which opening it would only enter. */
	readonly workspaceStands: boolean;
}

/** The Workspace's own directory, when it is a linked checkout this Workspace may remove. */
export interface WorkbenchWorktreeRemoval {
	/** The checked-out branch without `refs/heads/`, or null when HEAD is detached. */
	readonly branch: string | null;
	readonly path: string;
	/** Terminals that close with the Workspace. */
	readonly terminalCount: number;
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
 * What Git reported for the repository a Workspace stands in. The authority keeps the latest one for
 * each source it read, the Workspace or one of its Panels, and a command acts on it.
 */
export interface WorkbenchWorktreeDiscovery {
	/** Every other non-bare checkout of the repository, in Git's order. */
	readonly checkouts: readonly WorkbenchWorktreeCheckout[];
	readonly removal: WorkbenchWorktreeRemoval | null;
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
	| 'checkout-in-use'
	| 'checkout-not-found'
	| 'close-incomplete'
	| 'configuration-unavailable'
	| 'denied'
	| 'directory-in-use'
	| 'dirty'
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

/**
 * A command names the Workspace and, where it acts on one, the checkout the person was shown. The
 * authority refuses it as `source-changed` once its latest discovery for that source no longer
 * offers that checkout. A `panel` makes the source that Panel's terminal rather than the Workspace's
 * first terminal, and a `directory` that folder, where a creation or an opening reads Git first.
 */
export type WorkbenchWorktreeCommand =
	/**
	 * Creates a checkout with what the New Worktree form submitted and opens it in a Workspace. A
	 * missing branch is generated and a missing base is the one the settings give. From a Panel,
	 * whose repository nobody has read yet, the authority reads Git there first.
	 */
	| {
			/** The Agent the new Workspace's first terminal runs first; a reused Workspace starts nothing. */
			readonly agentStart?: WorkbenchAgentStartProvider | undefined;
			readonly base?: string | undefined;
			readonly branch?: string | undefined;
			readonly directory?: string | undefined;
			readonly kind: 'create';
			/** The Workspace's name; without it the Server names the Workspace after the branch. */
			readonly label?: string | undefined;
			readonly panel?: WorkbenchPanelTerminal;
			/** The new checkout's exact path. An omitted path follows the Session's `worktrees.path`. */
			readonly path?: string;
			readonly workspaceId: string;
	  }
	/** Opens a checkout in a Workspace; from a `directory`, also the checkout that holds the folder. */
	| {
			readonly directory?: string | undefined;
			readonly kind: 'open';
			readonly panel?: WorkbenchPanelTerminal;
			readonly path: string;
			readonly workspaceId: string;
	  }
	/**
	 * Closes the Workspace, then deletes its checkout. Git refuses a checkout with uncommitted changes
	 * unless `force` says the person was shown them, and the branch stays unless `deleteBranch` names
	 * it with the commit the person was shown. A page of the Workspace that asks before it is left
	 * stops it as `page-unsaved` unless `leaveConfirmed` says the person chose to leave it.
	 */
	| {
			readonly deleteBranch?: { readonly branch: string; readonly tip: string } | undefined;
			readonly directory?: string | undefined;
			readonly force?: boolean | undefined;
			readonly kind: 'remove';
			readonly leaveConfirmed?: boolean | undefined;
			readonly path: string;
			readonly workspaceId: string;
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
	/** `branch` is there when the removal was asked to delete the branch. */
	| { readonly kind: 'removed'; readonly branch?: WorkbenchWorktreeBranchOutcome }
	| {
			readonly kind: 'failed';
			readonly cause: WorkbenchWorktreeFailureCause;
			/** Why Git refused, in its own words; absent where it gave no reason. */
			readonly gitReason?: string;
			/** With `directory-in-use`, what is in use, where the Session says it. */
			readonly inUse?: WorkbenchWorktreeInUse;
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
	/** The repository Git identifies for a creation or opening. */
	readonly repositoryRoot?: string;
}

/** Git Worktrees for Workspaces, decided by the authority that owns the Workbench. */
export interface WorkbenchWorktrees {
	/**
	 * Reads Git where the Workspace's first terminal stands, where the terminal shown in `panel`
	 * stands, as the TUI's `Ctrl+B W` and `Ctrl+B O` read their focused Panel, or in `directory`.
	 */
	discover(
		workspaceId: string,
		panel?: WorkbenchPanelTerminal,
		directory?: string,
	): Promise<WorkbenchWorktreeDiscoveryResult>;
	/**
	 * The folder of the repository's main checkout where a creation from this source reads Git, for
	 * the New Worktree form's location; null when Git cannot say. Commands do not act on it.
	 */
	locate(
		workspaceId: string,
		panel?: WorkbenchPanelTerminal,
		directory?: string,
	): Promise<string | null>;
	/**
	 * What removing the Workspace's own checkout would discard; null where the Session cannot say,
	 * where a removal asks without it and keeps the branch.
	 */
	removalFacts(workspaceId: string): Promise<WorkbenchWorktreeRemovalFacts | null>;
	/** Reports what the command finds out as it goes, then settles with the operation. */
	run(
		command: WorkbenchWorktreeCommand,
		onFinding?: (finding: WorkbenchWorktreeFinding) => void,
	): Promise<WorkbenchWorktreeOutcome>;
}
