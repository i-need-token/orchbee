import type { ScmGitCommandKind } from '../model/scm-git-command';
import { SCM_GIT_UNCHANGED, type ScmGitCommandRun } from './scm-git-command-run';
import type { ScmGitCommandContext } from './ScmGitCommandContext';

/** The commands of VS Code's Worktrees submenu. */
export type ScmWorktreeCommandKind = Extract<
	ScmGitCommandKind,
	'create-worktree' | 'delete-worktree' | 'open-worktree'
>;

/** Git's worktree commands, which run Orchbee's own worktree flows. */
export function scmWorktreeCommands({
	model,
	session: { workspaceId },
	worktrees,
}: ScmGitCommandContext): Readonly<Record<ScmWorktreeCommandKind, ScmGitCommandRun>> {
	return {
		'create-worktree': async (_context, repository) =>
			worktrees === null ? SCM_GIT_UNCHANGED : worktrees.create({ repository, workspaceId }),
		'delete-worktree': async (_context, repository) => {
			const { rules } = model.state;
			return worktrees === null || rules === null
				? SCM_GIT_UNCHANGED
				: worktrees.remove(repository, rules);
		},
		'open-worktree': async (_context, repository) =>
			worktrees === null
				? SCM_GIT_UNCHANGED
				: worktrees.open({ path: repository, repository, workspaceId }),
	};
}
