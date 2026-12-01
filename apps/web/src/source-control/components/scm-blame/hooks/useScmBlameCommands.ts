import {
	createTypedActionRuntime,
	type ActionExecution,
	type ActionInvocationSource,
	type ActionRuntime,
	type ActionScope,
} from '@orchbee/actions';
import { useOrchbeeIntl } from '@orchbee/i18n';
import { useEffect, useMemo } from 'react';

import type { FileWorkspaceSession } from '../../../../file-session';
import {
	registerScmCommitActions,
	type ScmCommitActionCatalog,
} from '../../../actions/registerScmCommitActions';
import { SCM_COMMIT_ACTION_IDS } from '../../../actions/scm-commit-action-ids';
import {
	registerScmBlameActions,
	type ScmBlameActionCatalog,
} from '../../../blame/registerScmBlameActions';
import { SCM_BLAME_ACTION_IDS } from '../../../blame/scm-blame-action-ids';
import type { ScmCommittedLine } from '../../../blame/ScmBlameModel';

/** What a blamed line and its hover run. */
export interface ScmBlameCommands {
	copyHash(line: ScmCommittedLine): void;
	openCommit(line: ScmCommittedLine): void;
	/** Opens the commit's page, below its repository's, on GitHub. */
	openOnGitHub(line: ScmCommittedLine, repositoryUrl: string): void;
	writeToAuthor(email: string): void;
}

export interface ScmBlameCommandsOptions {
	readonly actionRuntime: ActionRuntime;
	/** The scope that blame's Actions nest in. */
	readonly actionScope: ActionScope;
	/** Opens a page in the person's browser; absent where no external browser port is wired. */
	readonly openExternal: ((target: string) => void) | undefined;
	/** Runs an Action a person invoked and says its refusal or failure. */
	readonly reportActionOutcome: (
		source: ActionInvocationSource,
		start: () => ActionExecution<unknown>,
	) => void;
	readonly session: FileWorkspaceSession;
}

/** Registers blame's Actions, and returns what runs them. */
export function useScmBlameCommands({
	actionRuntime,
	actionScope,
	openExternal,
	reportActionOutcome,
	session,
}: ScmBlameCommandsOptions): ScmBlameCommands {
	const intl = useOrchbeeIntl();
	const scope = useMemo(
		() => actionRuntime.createScope('source-control-blame', actionScope),
		[actionRuntime, actionScope],
	);
	const commits = useMemo(
		() => createTypedActionRuntime<ScmCommitActionCatalog>(actionRuntime),
		[actionRuntime],
	);
	const blame = useMemo(
		() => createTypedActionRuntime<ScmBlameActionCatalog>(actionRuntime),
		[actionRuntime],
	);
	useEffect(() => {
		const registration = registerScmCommitActions(commits, scope, { openExternal });
		return () => registration.dispose();
	}, [commits, openExternal, scope]);
	useEffect(() => {
		const registration = registerScmBlameActions(blame, scope, {
			intl,
			runtime: actionRuntime,
			session,
		});
		return () => registration.dispose();
	}, [actionRuntime, blame, intl, scope, session]);
	return useMemo((): ScmBlameCommands => {
		const options = { scope, source: 'button' } as const;
		return {
			copyHash: ({ commit: { commit } }) =>
				reportActionOutcome('button', () =>
					commits.execute(SCM_COMMIT_ACTION_IDS.copyHash, { commit }, options),
				),
			openCommit: ({ commit: { commit }, path, repository }) =>
				reportActionOutcome('button', () =>
					blame.execute(SCM_BLAME_ACTION_IDS.openCommit, { commit, path, repository }, options),
				),
			openOnGitHub: ({ commit: { commit } }, repositoryUrl) =>
				reportActionOutcome('button', () =>
					commits.execute(SCM_COMMIT_ACTION_IDS.openOnGitHub, { commit, repositoryUrl }, options),
				),
			writeToAuthor: (email) =>
				reportActionOutcome('button', () =>
					commits.execute(SCM_COMMIT_ACTION_IDS.writeToAuthor, { email }, options),
				),
		};
	}, [blame, commits, reportActionOutcome, scope]);
}
