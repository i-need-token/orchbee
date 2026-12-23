import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';

import type { GitMutation } from '../../../file-session';
import { COMPLETED } from '../constants/graph-act-results';
import type { NamedPoint } from '../facts/graph-points';
import type { GraphGit } from '../GraphGit';

/** Moves a branch that is not checked out; `done` says so, with a way back. */
export async function moveBranch(
	git: GraphGit,
	context: ActionExecutionContext,
	{ commit: from, reference: { short: name } }: NamedPoint,
	{ done, to }: { readonly done: string; readonly to: string },
): Promise<ActionResult<void>> {
	const { repository } = git;
	const move = (expected: string, commit: string): GitMutation => ({
		commit,
		from: expected,
		name,
		op: 'branch-move',
		repository,
	});
	const moved = await git.change(context, move(from, to));
	if (moved !== COMPLETED) return moved;
	git.undo.offer(done, { kind: 'runs', mutations: [move(to, from)] });
	return COMPLETED;
}
