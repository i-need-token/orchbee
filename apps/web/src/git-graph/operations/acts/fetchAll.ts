import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';

import type { GraphGit } from '../GraphGit';

/** Gets what every remote has; with `prune`, also forgets the branches they no longer have. */
export function fetchAll(
	git: GraphGit,
	context: ActionExecutionContext,
	prune: boolean,
): Promise<ActionResult<void>> {
	const { repository } = git;
	return git.change(
		context,
		{ background: false, op: 'fetch', prune, remote: { kind: 'all' }, repository },
		'fetch',
	);
}
