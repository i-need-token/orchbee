import type { ActionExecutionContext } from '@orchbee/actions';

import type { GitMutation } from '../../../file-session';
import type { GraphActivityKind } from '../GraphActivity';
import type { GraphGit } from '../GraphGit';
import { setAside } from './setAside';

/**
 * Makes a change with the uncommitted changes out of its way, which come back after it unless they
 * are to stay in their stash; whether it was made.
 */
export async function changeWithout(
	git: GraphGit,
	context: ActionExecutionContext,
	{
		activity,
		mutation,
		stay,
	}: {
		readonly activity: GraphActivityKind;
		readonly mutation: GitMutation;
		readonly stay: boolean;
	},
): Promise<boolean> {
	const aside = await setAside(git, context, { activity, untracked: true });
	if (aside === null) return false;
	const result = await git.run(context, mutation, activity);
	// A change that fails for another reason leaves everything as it was.
	if (result.kind === 'error' || !stay) {
		const { commit, index } = aside;
		const { repository } = git;
		const back = { commit, index, op: 'stash-pop', repository, staged: false } as const;
		await git.change(context, back, activity);
	}
	if (result.kind === 'ok') return true;
	git.settle(result.error);
	return false;
}
