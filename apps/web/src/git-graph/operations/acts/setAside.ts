import type { ActionExecutionContext } from '@orchbee/actions';

import type { GitStash } from '../../../file-session';
import type { GraphActivityKind } from '../GraphActivity';
import type { GraphGit } from '../GraphGit';

/**
 * Puts the uncommitted changes in a stash and gives it, for them to come back or to go for good; null
 * where they stayed, which is told.
 */
export async function setAside(
	git: GraphGit,
	context: ActionExecutionContext,
	{
		activity,
		untracked,
	}: {
		readonly activity: GraphActivityKind;
		/** Whether new files go too. */
		readonly untracked: boolean;
	},
): Promise<Pick<GitStash, 'commit' | 'index'> | null> {
	const { repository } = git;
	const mutation = { op: 'stash-push', repository, staged: false, untracked } as const;
	const stashed = await git.run(context, mutation, activity);
	if (stashed.kind === 'error') {
		git.settle(stashed.error);
		return null;
	}
	const read = await git.session.git.stashes({ repository }, context.signal);
	if (read.kind === 'error') {
		git.settle(read.error);
		return null;
	}
	return read.value.stashes[0] ?? null;
}
