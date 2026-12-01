import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { FileRecordStorage, FileWorkspaceSession } from '../../file-session';
import type { UserSettingsControl } from '../../user-settings';
import { ScmAutofetch } from '../model/ScmAutofetch';
import type { SourceControlNotifications } from '../types/source-control-ports';
import { followConnection, isConnectionMetered } from '../utils/metered-connection';
import { followWindowFocus, isWindowFocused } from '../utils/window-focus';

interface SourceControlAutofetchPorts {
	readonly notifications: SourceControlNotifications;
	readonly settings: UserSettingsControl | undefined;
	/** Where the question's answer is kept; without it, only the run remembers it. */
	readonly storage: FileRecordStorage | undefined;
}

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
 * the session, whether or not Source Control shows, and asks whether to turn it on.
 */
export function useSourceControlAutofetch(
	session: FileWorkspaceSession | null,
	{ notifications, settings, storage }: SourceControlAutofetchPorts,
): void {
	const intl = useOrchbeeIntl();
	const currentIntl = useMemoizedFn(() => intl);
	const [memory] = React.useState(() => ScmAutofetch.createMemory());
	React.useEffect(() => {
		if (session === null || settings === undefined) return undefined;
		const autofetch = new ScmAutofetch({
			intl: currentIntl,
			memory,
			notifications,
			session,
			settings,
			storage,
			window: WINDOW,
		});
		return () => autofetch.dispose();
	}, [currentIntl, memory, notifications, session, settings, storage]);
}
