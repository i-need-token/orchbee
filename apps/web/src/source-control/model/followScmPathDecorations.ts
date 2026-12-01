import type { FileWorkspaceSession } from '../../file-session';
import { ScmPathDecorations } from './ScmPathDecorations';

interface FollowedDecorations {
	readonly decorations: ScmPathDecorations;
	uses: number;
}

const followed = new WeakMap<FileWorkspaceSession, FollowedDecorations>();

/**
 * The session's one set of Git decorations, so each status is sorted once however many views draw
 * it. They follow the session until every caller released them.
 */
export function followScmPathDecorations(session: FileWorkspaceSession): {
	readonly decorations: ScmPathDecorations;
	readonly release: () => void;
} {
	let held = followed.get(session);
	if (held === undefined) {
		held = { decorations: new ScmPathDecorations(session), uses: 0 };
		followed.set(session, held);
	}
	const following = held;
	following.uses += 1;
	let released = false;
	return {
		decorations: following.decorations,
		release: () => {
			if (released) return;
			released = true;
			following.uses -= 1;
			if (following.uses > 0) return;
			followed.delete(session);
			following.decorations.dispose();
		},
	};
}
