import type { WorkbenchRepository, WorkbenchRepositorySurvey } from './workbench-repositories';
import type {
	WorkbenchBranchOpening,
	WorkbenchWorktreeDiscoveryResult,
	WorkbenchWorktreeMember,
	WorkbenchWorktreeOutcome,
} from './workbench-worktrees';

/** What one repository takes from then on in place of what every repository does. */
export interface WorkbenchWorktreeDefaults {
	readonly base?: string;
	/** The location rule, written as `worktrees.path` is. */
	readonly path?: string;
	/** The folder of the repository's main checkout. */
	readonly repository: string;
}

/** What a person entered in the form, which it shows again after the Session refused it. */
export interface WorkbenchWorktreeFormDraft {
	/** The repositories they added from another folder. */
	readonly added: readonly WorkbenchRepository[];
	/** The bases they changed, by the folder of the repository's Git database. */
	readonly bases: ReadonlyMap<string, string>;
	readonly keepsDefaults: boolean;
	readonly name: string;
	readonly path: string;
	/** The repositories they ticked, and unticked, by the folder of their Git database. */
	readonly ticks: ReadonlyMap<string, boolean>;
}

/** What the New Branch form submitted. */
export interface WorkbenchWorktreeFormAnswer {
	/** What the person wants the repositories to keep once this creation succeeded. */
	readonly defaults: readonly WorkbenchWorktreeDefaults[];
	readonly draft: WorkbenchWorktreeFormDraft;
	/** Opening what has the name already, or making the branch with its worktrees. */
	readonly opening: WorkbenchBranchOpening;
}

/** The settings that give the form's blank fields their defaults. */
export type WorkbenchWorktreeSettingId =
	| 'worktrees.base'
	| 'worktrees.path'
	| 'worktrees.repositories';

/** A Workspace whose folder takes the worktree of one more repository. */
export interface WorkbenchRepositoryAddition {
	readonly branch: string;
	/** The folder that holds its worktrees. */
	readonly folder: string;
	readonly members: readonly WorkbenchWorktreeMember[];
	/** The Workspace's name. */
	readonly workspace: string;
}

/** What the form shows when it opens. */
interface WorkbenchWorktreeFormPrefill {
	/** Adds a repository to a Workspace, whose branch is then the name; absent for a new branch. */
	readonly adds?: WorkbenchRepositoryAddition | undefined;
	/** What the person entered before the Session refused it, which `refusal` says. */
	readonly draft?: WorkbenchWorktreeFormDraft | undefined;
	/** What is known already of the repositories in reach, which shows until `read` answers. */
	readonly known: WorkbenchRepositorySurvey | null;
	/** The name that a blank field takes, as Start Agent proposes for its Agent; absent for the form's. */
	readonly name?: string | undefined;
	/** The name of the Project it starts from; null for none. */
	readonly project: string | null;
	readonly read: Promise<WorkbenchWorktreeDiscoveryResult>;
	readonly refusal?: Extract<WorkbenchWorktreeOutcome, { readonly kind: 'failed' }> | undefined;
}

/**
 * Opens the New Branch form and settles with what it submitted, or with null once the person cancels
 * it or `signal` aborts, which also closes it. Nothing is created before it settles.
 */
export type WorkbenchWorktreeFormRequest = (
	prefill: WorkbenchWorktreeFormPrefill,
	signal: AbortSignal,
) => Promise<WorkbenchWorktreeFormAnswer | null>;
