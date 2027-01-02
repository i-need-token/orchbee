import type {
	WorkbenchWorktreeBranchDeletion,
	WorkbenchWorktreeRemovalFacts,
} from './workbench-worktrees';

/** What the person confirmed in the removal question. */
export interface WorkbenchWorktreeRemovalAnswer {
	/** The branches to delete, by the path of the worktree that has each checked out. */
	readonly deleteBranches: ReadonlyMap<string, WorkbenchWorktreeBranchDeletion>;
	/** The person was shown that there are uncommitted changes, which the removal discards. */
	readonly force: boolean;
}

/** One worktree the removal deletes. */
interface WorkbenchWorktreeRemovalPart {
	/** The checked-out branch as Git listed it, for a question without facts; null when detached. */
	readonly branch: string | null;
	/** What deleting it would discard; null where the Session cannot say. */
	readonly facts: Promise<WorkbenchWorktreeRemovalFacts | null>;
	/** Its repository's name; null for the Workspace's only one. */
	readonly name: string | null;
	readonly path: string;
}

/** What the removal question shows. */
interface WorkbenchWorktreeRemovalQuestion {
	/** The Workspace's own folder, which goes with its worktrees. */
	readonly path: string;
	readonly parts: readonly WorkbenchWorktreeRemovalPart[];
	/**
	 * What the person answered before Git refused the removal for uncommitted changes, so this one
	 * asks to remove anyway; absent for the first question.
	 */
	readonly refused?: WorkbenchWorktreeRemovalAnswer | undefined;
	/** The terminals that close with the Workspace; null where that is closed already. */
	readonly terminalCount: number | null;
	/** The Workspace's name. */
	readonly workspace: string;
}

/**
 * Opens the removal question and settles with what the person confirmed, or with null once they
 * cancel it or `signal` aborts, which also closes it. Nothing is removed before it settles.
 */
export type WorkbenchWorktreeRemovalRequest = (
	question: WorkbenchWorktreeRemovalQuestion,
	signal: AbortSignal,
) => Promise<WorkbenchWorktreeRemovalAnswer | null>;
