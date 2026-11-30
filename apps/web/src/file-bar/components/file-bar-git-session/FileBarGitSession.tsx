import type { ReactNode } from 'react';

import { useSourceControlNotices, useSourceControlPrompts } from '../../../source-control';
import type { FileBarGitSessionProps } from '../../file-bar-contract';

/**
 * Source Control's part of the window beyond its view, with the column shown or hidden: the
 * credential, passphrase and host-key questions of the session the Workbench holds and of those Git
 * operations keep, asked in the window's quick input, and what VS Code's Git tells on its own about
 * the held session's repositories. It stays while the File Bar's chunk is loaded, so what it told is
 * remembered for the run, and it renders nothing.
 */
export function FileBarGitSession({
	gitSessions,
	notifications,
	openExternal,
	quickInput,
	session,
	settings,
}: FileBarGitSessionProps): ReactNode {
	useSourceControlPrompts(gitSessions, quickInput);
	useSourceControlNotices(session, { notifications, openExternal, quickInput, settings });
	return null;
}
