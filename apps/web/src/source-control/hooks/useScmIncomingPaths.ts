import { useSyncExternalStore } from 'react';

import type { GitPort } from '../../file-session';
import type { ScmIncomingPaths } from '../model/ScmIncomingChanges';
import { scmIncomingChangesOf } from '../model/scmIncomingChangesOf';

const NO_PATHS: ScmIncomingPaths = new Map();

function subscribeToNothing(): () => void {
	return () => undefined;
}

/** The paths the session's upstreams changed, which are read while anything follows them. */
export function useScmIncomingPaths(git: GitPort | null): ScmIncomingPaths {
	const incoming = git === null ? null : scmIncomingChangesOf(git);
	return useSyncExternalStore(
		incoming?.subscribe ?? subscribeToNothing,
		() => incoming?.paths ?? NO_PATHS,
	);
}
