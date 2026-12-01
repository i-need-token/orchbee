import * as React from 'react';

import type { FileWorkspaceSession } from '../../file-session';
import { followScmPathDecorations } from '../model/followScmPathDecorations';
import type { ScmPathDecorations } from '../model/ScmPathDecorations';

/**
 * The Git decorations of the session it is given, which follow its status while the caller is
 * mounted; null without a session and before the first effect. Another session brings its own.
 */
export function useScmPathDecorations(
	session: FileWorkspaceSession | null,
): ScmPathDecorations | null {
	const [decorations, setDecorations] = React.useState<ScmPathDecorations | null>(null);
	React.useEffect(() => {
		if (session === null) return undefined;
		const followed = followScmPathDecorations(session);
		setDecorations(followed.decorations);
		return () => {
			setDecorations(null);
			followed.release();
		};
	}, [session]);
	return decorations;
}
