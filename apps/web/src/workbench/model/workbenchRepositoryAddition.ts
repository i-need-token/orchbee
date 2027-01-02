import { workspaceWorktrees } from '@orchbee/workbench-client-protocol';

import type { WorkbenchWorkspace } from '../../project-workspace';
import type { WorkbenchRepositorySurvey } from '../types/workbench-repositories';
import type { WorkbenchRepositoryAddition } from '../types/workbench-worktree-form';
import type { WorkbenchWorktreeMember } from '../types/workbench-worktrees';

/**
 * How a Workspace takes the worktree of one more repository: beside its own, in the folder that holds
 * them, on the branch that all of them have. Null for a Workspace without such a folder, as the main
 * checkout's and that of a worktree which lies alone.
 */
export function workbenchRepositoryAddition(
	{ directory, name }: Pick<WorkbenchWorkspace, 'directory' | 'name'>,
	{ repositories, together }: WorkbenchRepositorySurvey,
): WorkbenchRepositoryAddition | null {
	if (!together || directory === null) return null;
	const worktrees = workspaceWorktrees(repositories, directory.path);
	if (worktrees === null || worktrees.branch === null || worktrees.folder === null) return null;
	const { branch, folder } = worktrees;
	return {
		branch,
		folder,
		members: worktrees.members.flatMap(([repository, checkout]): WorkbenchWorktreeMember[] => {
			const found = repositories[repository];
			const worktree = found?.checkouts[checkout];
			return found === undefined || worktree === undefined
				? []
				: [{ branch: worktree.branch, name: found.name, path: worktree.path }];
		}),
		workspace: name,
	};
}
