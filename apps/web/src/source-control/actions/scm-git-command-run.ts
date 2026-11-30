import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';

/** Runs a Git command of a repository and reports what its Action does. */
export type ScmGitCommandRun = (
	context: ActionExecutionContext,
	repository: string,
) => Promise<ActionResult<void>>;

export const SCM_GIT_CANCELLED: ActionResult<void> = { kind: 'cancelled' };
export const SCM_GIT_COMPLETED: ActionResult<void> = { kind: 'completed' };
export const SCM_GIT_UNCHANGED: ActionResult<void> = { kind: 'unchanged' };
