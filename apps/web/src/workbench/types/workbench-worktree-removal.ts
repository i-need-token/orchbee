import type { WorkbenchWorktreeRemovalFacts } from './workbench-worktrees';

/** What the person confirmed in the removal question. */
export interface WorkbenchWorktreeRemovalAnswer {
	/** The branch and the commit it named when the person was shown it; null keeps the branch. */
	readonly deleteBranch: { readonly branch: string; readonly tip: string } | null;
	/** The person was shown that the checkout has uncommitted changes, which the removal discards. */
	readonly force: boolean;
}

/** What the removal question shows. */
interface WorkbenchWorktreeRemovalQuestion {
	/** The checked-out branch as Git listed it, for a question without facts; null when detached. */
	readonly branch: string | null;
	/**
	 * Whether to delete the branch at first when the facts offer it; absent for the default, which
	 * deletes a merged branch only.
	 */
	readonly deleteBranch?: boolean;
	/** What the removal would discard; null where the Session cannot say. */
	readonly facts: Promise<WorkbenchWorktreeRemovalFacts | null>;
	readonly path: string;
	/** Git refused the last removal for uncommitted changes, so this one asks to remove anyway. */
	readonly refusedForChanges: boolean;
	readonly terminalCount: number;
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
