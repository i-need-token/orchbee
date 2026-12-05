import * as React from 'react';

import type { FileWorkspaceSession } from '../../file-session';
import type { UserSettingsControl } from '../../user-settings';
import { ScmAutofetch } from '../model/ScmAutofetch';
import { followConnection, isConnectionMetered } from '../utils/metered-connection';
import { followWindowFocus, isWindowFocused } from '../utils/window-focus';

/** When background fetches may run in this window. */
const WINDOW: ConstructorParameters<typeof ScmAutofetch>[0]['window'] = {
	isFocused: isWindowFocused,
	isMetered: isConnectionMetered,
	subscribe: (listener) => {
		const unfollow = [followConnection(listener), followWindowFocus(listener)];
		return () => {
			for (const each of unfollow) each();
		};
	},
};

/**
 * Fetches the session's repositories periodically while `git.autofetch` is on and the caller keeps
 * the session, whether or not Source Control shows.
 */
export function useSourceControlAutofetch(
	session: FileWorkspaceSession | null,
	settings: UserSettingsControl | undefined,
): void {
	const [memory] = React.useState(() => ScmAutofetch.createMemory());
	React.useEffect(() => {
		if (session === null || settings === undefined) return undefined;
		const autofetch = new ScmAutofetch({ memory, session, settings, window: WINDOW });
		return () => autofetch.dispose();
	}, [memory, session, settings]);
}
