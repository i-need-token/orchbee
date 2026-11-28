import type { ReactNode } from 'react';

import { useSourceControlPrompts } from '../../../source-control';
import type { FileBarGitSessionProps } from '../../file-bar-contract';

/**
 * Source Control's part of the window for the session the Workbench holds, with the column shown or
 * hidden: Git's credential, passphrase and host-key questions for that Workspace, asked in the
 * window's quick input. It renders nothing.
 */
export function FileBarGitSession({ quickInput, session }: FileBarGitSessionProps): ReactNode {
	useSourceControlPrompts(session.git, quickInput);
	return null;
}
