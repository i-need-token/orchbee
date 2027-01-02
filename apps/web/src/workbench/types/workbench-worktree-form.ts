/** What one repository takes from then on in place of what every repository does. */
export interface WorkbenchWorktreeDefaults {
	readonly base?: string;
	/** The location rule, written as `worktrees.path` is. */
	readonly path?: string;
	/** The folder of the repository's main checkout. */
	readonly repository: string;
}

/** What the New Worktree form submitted. Blank fields leave the defaults in force. */
export interface WorkbenchWorktreeFormAnswer {
	/** The branch, tag or commit to start from; null takes the default the settings give. */
	readonly base: string | null;
	/** The branch to create; null generates one and gives the Workspace a default name. */
	readonly branch: string | null;
	/** What the person wants the repository to keep once this creation succeeded. */
	readonly defaults?: WorkbenchWorktreeDefaults;
	/** An exact checkout folder for this creation only. */
	readonly path?: string;
}

/** The settings that give the form's blank fields their defaults. */
export type WorkbenchWorktreeSettingId =
	| 'worktrees.base'
	| 'worktrees.path'
	| 'worktrees.repositories';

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
