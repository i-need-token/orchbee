import * as React from 'react';

import type { FileWorkspaceSession } from '../../file-session';
import type { ScmClosedRepositories } from '../model/ScmClosedRepositories';
import { scmWorkspaceOf } from '../model/scmWorkspaceOf';
import { sourceControlCount } from '../model/sourceControlCount';
import { useGitClientFocus } from './useGitClientFocus';

interface CountStore {
	readonly read: () => number | null;
	readonly subscribe: (listener: () => void) => () => void;
}

const NO_COUNT: CountStore = { read: () => null, subscribe: () => () => undefined };

/** Follows a session's summary, and nothing else, and the repositories closed in its Workspace. */
function createCountStore(
	session: FileWorkspaceSession,
	closed: ScmClosedRepositories,
): CountStore {
	const workspace = scmWorkspaceOf(session.git);
	return {
		read: () => {
			const { repositories, summary } = workspace.state;
			if (summary === null) return null;
			return sourceControlCount(repositories, closed.of(session.workspaceId));
		},
		subscribe: (listener) => {
			const unobserve = workspace.observe(listener, { status: false });
			const unsubscribe = closed.subscribe(listener);
			return () => {
				unsubscribe();
				unobserve();
			};
		},
	};
}

/**
 * The pending changes Source Control lists for a session's Workspace, which the File Bar's Source
 * Control toggle shows and the Search view's Search only in Changed Files waits for, or null before
 * its first summary and without a session. It counts from the summary Source Control's rows follow,
 * never a status page, so the count costs the Workspace nothing beyond the stream that also feeds the
 * Explorer's decorations. Like any follower of the summary, it tells the backend whether the window
 * has focus, which the automatic refresh after a file change waits for, so the count follows changes
 * while Source Control is hidden.
 */
export function useSourceControlCount(
	session: FileWorkspaceSession | null,
	closed: ScmClosedRepositories,
): number | null {
	useGitClientFocus(session?.git ?? null);
	const store = React.useMemo(
		() => (session === null ? NO_COUNT : createCountStore(session, closed)),
		[closed, session],
	);
	return React.useSyncExternalStore(store.subscribe, store.read);
}
