import type { FileWorkspaceSession } from '../../file-session';
import { ScmPathDecorations } from './ScmPathDecorations';

const kept = new WeakMap<FileWorkspaceSession, ScmPathDecorations>();

/**
 * The session's one set of Git decorations, so each status is sorted once however many views draw
 * it. It lives as long as the session, and follows it while any of them has it awake.
 */
export function scmPathDecorationsOf(session: FileWorkspaceSession): ScmPathDecorations {
	let decorations = kept.get(session);
	if (decorations === undefined) {
		decorations = new ScmPathDecorations(session);
		kept.set(session, decorations);
	}
	return decorations;
}

/** Has the session's views start from new decorations, as its files are now in another place. */
export function forgetScmPathDecorations(session: FileWorkspaceSession): void {
	kept.delete(session);
}
