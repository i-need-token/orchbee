/** What the New Worktree form submitted. Blank fields leave the defaults in force. */
export interface WorkbenchWorktreeFormAnswer {
	/** The branch, tag or commit to start from; null takes the default the settings give. */
	readonly base: string | null;
	/** The branch to create; null generates one and gives the Workspace a default name. */
	readonly branch: string | null;
	/** An exact checkout folder for this creation only. */
	readonly path?: string;
}

/** The settings that give the form's blank fields their defaults. */
export type WorkbenchWorktreeSettingId = 'worktrees.base' | 'worktrees.path';

/** What the form shows when it opens. */
interface WorkbenchWorktreeFormPrefill {
	/** Blank for the default, or the branch Start Agent proposes for its Agent. */
	readonly branch: string;
	/**
	 * The folder of the repository's main checkout once Git reports it, which the form's location
	 * fills in; null when Git cannot say.
	 */
	readonly repository: Promise<string | null>;
}

/**
 * Opens the New Worktree form and settles with what it submitted, or with null once the person
 * cancels it or `signal` aborts, which also closes it. Nothing is created before it settles.
 */
export type WorkbenchWorktreeFormRequest = (
	prefill: WorkbenchWorktreeFormPrefill,
	signal: AbortSignal,
) => Promise<WorkbenchWorktreeFormAnswer | null>;
