import type { IntlShape } from '@orchbee/i18n';
import * as React from 'react';

import type { FileBarModule } from '../../file-bar';
import type { FileSessionRegistry } from '../../file-session';
import type { SourceControlGitSessions, SourceControlNotifications } from '../../source-control';
import type { WorkbenchQuestions } from '../components/workbench-question-dialog/model/WorkbenchQuestions';
import { WorkbenchListedRepositories } from './WorkbenchListedRepositories';
import type { WorkbenchListedRepositoryPlace } from './WorkbenchListedRepository';

interface UseWorkbenchListedRepositoriesOptions extends Pick<
	WorkbenchListedRepositoryPlace,
	'machineOf' | 'terminalsOn'
> {
	readonly gitSessions: SourceControlGitSessions;
	readonly intl: IntlShape;
	/** The File Bar's chunk, whose Source Control reads the changes; null until it has loaded. */
	readonly loaded: FileBarModule | null;
	readonly notifications: SourceControlNotifications;
	readonly questions: Pick<WorkbenchQuestions, 'ask'>;
	readonly sessions: FileSessionRegistry | null;
	/** The terminal whose files the File Bar shows, by its Presentation; null for the Workspace's own. */
	readonly terminal: string | null;
	/** The active Workspace; null outside a Workspace. */
	readonly workspaceId: string | null;
}

/** The repositories whose changes the active Workspace's tabs list, whichever files the File Bar shows. */
export function useWorkbenchListedRepositories({
	gitSessions,
	intl,
	loaded,
	machineOf,
	notifications,
	questions,
	sessions,
	terminal,
	terminalsOn,
	workspaceId,
}: UseWorkbenchListedRepositoriesOptions): WorkbenchListedRepositories | null {
	const listedIn = React.useMemo(() => {
		if (loaded === null || sessions === null) return null;
		// A Workspace shown again reads its lists where it did last.
		const known = new Map<string, WorkbenchListedRepositories>();
		return (id: string): WorkbenchListedRepositories => {
			const before = known.get(id);
			if (before !== undefined) return before;
			const listed: WorkbenchListedRepositories = new WorkbenchListedRepositories({
				changesOf: (session) =>
					loaded.overlayChanges(session, intl, {
						gitSessions,
						list: listed.of,
						notifications,
						questions,
					}),
				machineOf,
				sessions,
				terminalsOn,
				workspaceId: id,
			});
			known.set(id, listed);
			return listed;
		};
	}, [gitSessions, intl, loaded, machineOf, notifications, questions, sessions, terminalsOn]);
	const repositories = workspaceId === null ? null : (listedIn?.(workspaceId) ?? null);
	React.useEffect(() => repositories?.follow(terminal), [repositories, terminal]);
	return repositories;
}
