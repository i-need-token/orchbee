import type { FilePathRules } from './file-resource';
import type { FileWorkspaceSession } from './file-session-port';
import { readFileSnapshot } from './readFileSnapshot';

/** The session's path rules, from its root stream's snapshot; null once the signal or the wait ends. */
export function readFilePathRules(
	session: FileWorkspaceSession,
	signal: AbortSignal,
): Promise<FilePathRules | null> {
	return readFileSnapshot(session, signal).then((snapshot) => snapshot?.rules ?? null);
}
