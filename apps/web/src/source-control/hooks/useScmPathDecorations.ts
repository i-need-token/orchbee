import * as React from 'react';

import type { FileWorkspaceSession } from '../../file-session';
import { scmPathDecorationsOf } from '../model/scm-session-decorations';
import type { ScmPathDecorations } from '../model/ScmPathDecorations';

/**
 * The Git decorations of the session it is given, which follow its status while the caller is
 * mounted and start as they last were; null without a session.
 */
export function useScmPathDecorations(
	session: FileWorkspaceSession | null,
): ScmPathDecorations | null {
	const decorations = session === null ? null : scmPathDecorationsOf(session);
	React.useLayoutEffect(() => decorations?.wake(), [decorations]);
	return decorations;
}
