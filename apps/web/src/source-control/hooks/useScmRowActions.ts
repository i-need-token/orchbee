import type { ActionRuntime, ActionScope } from '@orchbee/actions';
import { useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type {
	DesktopLocalFileHost,
	FileResource,
	FileWorkspaceSession,
} from '../../file-session';
import { scmRowActions, type ScmRowCommands } from '../actions/scmRowActions';
import type { SourceControlModel } from '../model/SourceControlModel';
import type {
	SourceControlGitSessions,
	SourceControlNotifications,
	SourceControlQuestions,
	SourceControlTerminals,
	SourceControlTextFiles,
} from '../types/source-control-ports';

interface UseScmRowActionsOptions {
	readonly gitSessions: SourceControlGitSessions;
	readonly localFileHost: DesktopLocalFileHost | null;
	readonly model: SourceControlModel | null;
	readonly notifications: SourceControlNotifications;
	readonly questions: SourceControlQuestions;
	/** Shows the Explorer with a file selected. */
	readonly revealInExplorer: (resource: FileResource) => void;
	readonly runtime: ActionRuntime;
	/** Source Control's own scope, which the row Actions register in. */
	readonly scope: ActionScope;
	readonly session: FileWorkspaceSession | null;
	readonly terminals: SourceControlTerminals;
	readonly textFiles: SourceControlTextFiles;
}

/** Registers the rows' Actions while the view shows a Workspace, and returns what the rows run. */
export function useScmRowActions({
	gitSessions,
	localFileHost,
	model,
	notifications,
	questions,
	revealInExplorer,
	runtime,
	scope,
	session,
	terminals,
	textFiles,
}: UseScmRowActionsOptions): ScmRowCommands {
	const intl = useOrchbeeIntl();
	const actions = React.useMemo(() => scmRowActions(runtime, scope), [runtime, scope]);
	React.useEffect(() => {
		if (model === null || session === null) return undefined;
		const registration = actions.register({
			gitSessions,
			intl,
			localFileHost,
			model,
			notifications,
			questions,
			revealInExplorer,
			session,
			terminals,
			textFiles,
		});
		return () => registration.dispose();
	}, [
		actions,
		gitSessions,
		intl,
		localFileHost,
		model,
		notifications,
		questions,
		revealInExplorer,
		session,
		terminals,
		textFiles,
	]);
	return actions.commands;
}
