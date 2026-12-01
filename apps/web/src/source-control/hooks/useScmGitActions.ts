import type { ActionRuntime, ActionScope } from '@orchbee/actions';
import { useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { FileRecordStorage, FileWorkspaceSession } from '../../file-session';
import { scmGitActions, type ScmGitCommands } from '../actions/scmGitActions';
import type { ScmRowCommands } from '../actions/scmRowActions';
import type { SourceControlModel } from '../model/SourceControlModel';
import type {
	SourceControlGitSessions,
	SourceControlNotifications,
	SourceControlQuestions,
	SourceControlQuickInput,
	SourceControlUnsavedFiles,
	SourceControlWorktrees,
} from '../types/source-control-ports';

interface UseScmGitActionsOptions {
	readonly gitSessions: SourceControlGitSessions;
	readonly model: SourceControlModel | null;
	readonly notifications: SourceControlNotifications;
	readonly questions: SourceControlQuestions;
	readonly quickInput: SourceControlQuickInput;
	/** What the view's rows run, such as Discard All Changes, which a forced checkout starts with. */
	readonly rowCommands: ScmRowCommands;
	readonly runtime: ActionRuntime;
	/** Source Control's own scope, which the Git Actions register in. */
	readonly scope: ActionScope;
	readonly session: FileWorkspaceSession | null;
	readonly storage: FileRecordStorage | undefined;
	readonly unsavedFiles: SourceControlUnsavedFiles;
	readonly worktrees: SourceControlWorktrees | null;
}

/**
 * Registers the Actions that commit, change branches, tags, stashes and remotes, and reach remotes
 * while the view shows a Workspace, and returns what the commit input, the action button, the
 * repository rows and the menus run.
 */
export function useScmGitActions({
	gitSessions,
	model,
	notifications,
	questions,
	quickInput,
	rowCommands,
	runtime,
	scope,
	session,
	storage,
	unsavedFiles,
	worktrees,
}: UseScmGitActionsOptions): ScmGitCommands {
	const intl = useOrchbeeIntl();
	const actions = React.useMemo(() => scmGitActions(runtime, scope), [runtime, scope]);
	React.useEffect(() => {
		if (model === null || session === null) return undefined;
		const registration = actions.register({
			discardAll: async (repository) => {
				const target = { group: 'workingTree', kind: 'group', repository } as const;
				const discarding = rowCommands.run('clean-all', target, 'button');
				return (await discarding?.completion)?.kind === 'completed';
			},
			gitSessions,
			intl,
			model,
			notifications,
			questions,
			quickInput,
			session,
			storage,
			unsavedFiles,
			worktrees,
		});
		return () => registration.dispose();
	}, [
		actions,
		gitSessions,
		intl,
		model,
		notifications,
		questions,
		quickInput,
		rowCommands,
		session,
		storage,
		unsavedFiles,
		worktrees,
	]);
	return actions.commands;
}
