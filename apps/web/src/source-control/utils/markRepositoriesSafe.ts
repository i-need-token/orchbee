import type { FileError, FileWorkspaceSession } from '../../file-session';
import { gitRequestId } from './gitRequestId';

/**
 * Marks repositories safe in the user's global Git configuration, up to the first refusal, which it
 * returns. Discovery opens each repository it marked.
 */
export async function markRepositoriesSafe(
	session: FileWorkspaceSession,
	repositories: readonly string[],
	signal: AbortSignal,
): Promise<FileError | null> {
	for (const path of repositories) {
		const result = await session.git.run(gitRequestId(), { op: 'mark-safe', path }, signal);
		if (result.kind === 'error') return result.error;
	}
	return null;
}
