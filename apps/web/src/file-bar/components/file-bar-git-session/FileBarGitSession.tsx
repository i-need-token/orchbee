import type { ReactNode } from 'react';

import { useSourceControlNotices, useSourceControlPrompts } from '../../../source-control';
import type { FileBarGitSessionProps } from '../../file-bar-contract';

/**
 * Source Control's part of the window beyond its view, for the session the Workbench holds with
 * the column shown or hidden: Git's credential, passphrase and host-key questions for that
 * Workspace, asked in the window's quick input, and what VS Code's Git tells on its own about the
 * Workspace's repositories. It stays while the File Bar's chunk is loaded, so what it told is
 * remembered for the run, and it renders nothing.
 */
export function FileBarGitSession({
	notifications,
	openExternal,
	quickInput,
	session,
	settings,
}: FileBarGitSessionProps): ReactNode {
	useSourceControlPrompts(session?.git ?? null, quickInput);
	useSourceControlNotices(session, { notifications, openExternal, quickInput, settings });
	return null;
}
