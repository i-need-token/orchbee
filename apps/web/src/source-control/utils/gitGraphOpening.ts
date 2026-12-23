import type { ActionInvocationSource, ActionRuntime, ActionScope } from '@orchbee/actions';

import type { FileWorkspaceSession } from '../../file-session';
import { GIT_GRAPH_ACTION_IDS, type OpenGitGraphInput } from '../../git-graph-actions';

interface GitGraphOpeningPlace {
	readonly runtime: ActionRuntime;
	readonly scope: ActionScope;
	/** The session that shows the repository. */
	readonly session: Pick<FileWorkspaceSession, 'terminal' | 'workspaceId'>;
}

/**
 * What opens a repository's whole history as a graph in a tab, at a commit where one is given, through
 * the Workbench's Action; null where the window shows no graphs.
 */
export function gitGraphOpening(
	{ runtime, scope, session: { terminal, workspaceId } }: GitGraphOpeningPlace,
	repository: string,
	commit?: string,
): ((source: ActionInvocationSource) => void) | null {
	const input: OpenGitGraphInput = { commit, repository, terminal, workspaceId };
	const { open } = GIT_GRAPH_ACTION_IDS;
	const offered = runtime.resolveAction(open, input, { scope, source: 'menu' });
	if (offered?.availability.kind !== 'enabled') return null;
	return (source) => {
		runtime.execute(open, input, { scope, source });
	};
}
