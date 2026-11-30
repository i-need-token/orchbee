import type { ActionResult } from '@orchbee/actions';
import type { IntlShape } from '@orchbee/i18n';

import type { FileError, FileWorkspaceSession } from '../../file-session';
import type { SourceControlNotifications } from '../types/source-control-ports';
import { gitFailureNotice } from '../utils/gitFailureNotice';
import { gitRequestId } from '../utils/gitRequestId';
import type { ScmCurrentChange } from './scm-discard';

interface ScmGitRunOptions {
	readonly intl: IntlShape;
	readonly notifications: SourceControlNotifications;
	readonly session: FileWorkspaceSession;
}

/** The Git changes of listed files, as the rows and the overlay's editors make them. */
interface ScmGitRun {
	/** Runs one change of the files in each of their repositories; the first failure ends it. */
	paths(
		op: 'discard' | 'stage' | 'unstage',
		changes: readonly ScmCurrentChange[],
		signal: AbortSignal,
	): Promise<FileError | null>;
	/**
	 * What an Action that ran a Git call reports, its failure told in VS Code's words. Every Git call
	 * follows its Action's commit point, so a cancellation that stops one leaves what ran unknown: the
	 * Action fails rather than cancels, and nobody is told.
	 */
	settle(error: FileError | null): ActionResult<void>;
}

/** The paths of changes by the repository that lists them. */
export function pathsByRepository(changes: readonly ScmCurrentChange[]): Map<string, string[]> {
	const paths = new Map<string, string[]>();
	for (const { repository, resource } of changes) {
		const list = paths.get(repository);
		if (list === undefined) paths.set(repository, [resource.path]);
		else list.push(resource.path);
	}
	return paths;
}

/** The Git changes of one session's files. */
export function scmGitRun({ intl, notifications, session }: ScmGitRunOptions): ScmGitRun {
	return {
		paths: async (op, changes, signal) => {
			for (const [repository, paths] of pathsByRepository(changes)) {
				const result = await session.git.run(gitRequestId(), { op, paths, repository }, signal);
				if (result.kind === 'error') return result.error;
			}
			return null;
		},
		settle: (error) => {
			if (error === null) return { kind: 'completed' };
			if (error.code !== 'cancelled') void notifications.notify(gitFailureNotice(intl, error));
			return { failure: { code: error.code }, kind: 'failed' };
		},
	};
}
