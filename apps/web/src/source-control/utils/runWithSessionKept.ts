import type { FileWorkspaceSession } from '../../file-session';
import type { SourceControlGitSessions } from '../types/source-control-ports';

/**
 * Runs an operation with its session kept until it settles, so that leaving the Workspace stops
 * neither what Git is doing nor the steps and questions that follow.
 */
export async function runWithSessionKept<Result>(
	gitSessions: SourceControlGitSessions,
	session: FileWorkspaceSession,
	run: () => Promise<Result> | Result,
): Promise<Result> {
	const release = gitSessions.keep(session);
	try {
		return await run();
	} finally {
		release();
	}
}
