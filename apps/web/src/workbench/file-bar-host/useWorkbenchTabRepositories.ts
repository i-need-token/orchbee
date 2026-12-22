import type { IntlShape } from '@orchbee/i18n';
import * as React from 'react';

import type { FileBarModule } from '../../file-bar';
import type { FileSessionRegistry } from '../../file-session';
import type { SourceControlGitSessions, SourceControlNotifications } from '../../source-control';
import type { WorkbenchQuestions } from '../components/workbench-question-dialog/model/WorkbenchQuestions';
import { WorkbenchTabRepositories } from './WorkbenchTabRepositories';
import type { WorkbenchTabRepositoryPlace } from './WorkbenchTabRepository';

interface UseWorkbenchTabRepositoriesOptions extends Pick<
	WorkbenchTabRepositoryPlace,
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

/** The repositories whose Git the active Workspace's tabs show, whichever files the File Bar shows. */
export function useWorkbenchTabRepositories({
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
}: UseWorkbenchTabRepositoriesOptions): WorkbenchTabRepositories | null {
	const repositoriesIn = React.useMemo(() => {
		if (loaded === null || sessions === null) return null;
		// A Workspace shown again reads its tabs' Git where it did last.
		const known = new Map<string, WorkbenchTabRepositories>();
		return (id: string): WorkbenchTabRepositories => {
			const before = known.get(id);
			if (before !== undefined) return before;
			const repositories: WorkbenchTabRepositories = new WorkbenchTabRepositories({
				changesOf: (session) =>
					loaded.overlayChanges(session, intl, {
						gitSessions,
						notifications,
						questions,
						tabs: repositories,
					}),
				machineOf,
				sessions,
				terminalsOn,
				workspaceId: id,
			});
			known.set(id, repositories);
			return repositories;
		};
	}, [gitSessions, intl, loaded, machineOf, notifications, questions, sessions, terminalsOn]);
	const shown = workspaceId === null ? null : (repositoriesIn?.(workspaceId) ?? null);
	React.useEffect(() => shown?.follow(terminal), [shown, terminal]);
	return shown;
}
