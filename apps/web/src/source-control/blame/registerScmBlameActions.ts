import {
	defineAction,
	type ActionDisposable,
	type ActionExecutionContext,
	type ActionResult,
	type ActionRuntime,
	type ActionScope,
	type ActionSignature,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { sourceControlMessages, type IntlShape } from '@orchbee/i18n';
import { z } from 'zod';

import type { FileWorkspaceSession } from '../../file-session';
import { openScmTab } from '../actions/openScmTab';
import { SCM_GIT_CATEGORY } from '../actions/scm-action-categories';
import { scmActionInput } from '../actions/scmActionInput';
import { scmGraphSubject } from '../graph/scm-graph-row-text';
import { scmShortCommit } from '../utils/scm-ref-entries';
import { readScmCommit } from './readScmCommit';
import { SCM_BLAME_ACTION_IDS } from './scm-blame-action-ids';

interface ScmBlameCommitInput {
	/** The commit's whole hash. */
	readonly commit: string;
	/** The file whose change in the commit shows first. */
	readonly path: string;
	readonly repository: string;
}

export interface ScmBlameActionCatalog {
	readonly [SCM_BLAME_ACTION_IDS.openCommit]: ActionSignature<ScmBlameCommitInput>;
}

interface ScmBlameActionsOptions {
	readonly intl: IntlShape;
	readonly runtime: ActionRuntime;
	readonly session: FileWorkspaceSession;
}

const TEXT = z.string().min(1);

const COMMIT_INPUT = scmActionInput<ScmBlameCommitInput>(
	'ScmBlameCommitInput',
	'expected-source-control-blame-commit-input',
	z.object({ commit: TEXT, path: TEXT, repository: TEXT }),
);

/** Registers what VS Code's blame opens of a commit it names. */
export function registerScmBlameActions(
	typed: TypedActionRuntime<ScmBlameActionCatalog>,
	scope: ActionScope,
	{ intl, runtime, session }: ScmBlameActionsOptions,
): ActionDisposable {
	const openCommit = async (
		context: ActionExecutionContext,
		{ commit, path, repository }: ScmBlameCommitInput,
	): Promise<ActionResult<void>> => {
		const read = await readScmCommit(session.git, { commit, repository }, context.signal);
		if (read.kind === 'error') {
			const { code } = read.error;
			return code === 'cancelled' ? { kind: 'cancelled' } : { failure: { code }, kind: 'failed' };
		}
		return openScmTab(runtime, scope, context, {
			change: {
				commit,
				kind: 'commit-diff',
				parent: read.value.parents[0] ?? null,
				repository,
				reveal: path,
				title: intl.formatMessage(sourceControlMessages.timelineCommitTitle, {
					ref: scmShortCommit(commit),
					subject: scmGraphSubject(read.value),
				}),
			},
			focus: true,
			preview: true,
			terminal: session.terminal,
			workspaceId: session.workspaceId,
		});
	};
	// VS Code parity: git.viewCommit, as the blame's status bar item and its hover run it.
	return typed.register(
		scope,
		defineAction({
			category: SCM_GIT_CATEGORY,
			execution: {
				concurrency: 'parallel',
				concurrencyKey: () => 'source-control-blame',
				mode: 'foreground',
			},
			getAvailability: () => ({ kind: 'enabled' }),
			// VS Code keeps it out of its command palette, whose commands name no commit.
			getDiscoveryAvailability: () => ({ kind: 'hidden' }),
			handler: { execute: openCommit },
			id: SCM_BLAME_ACTION_IDS.openCommit,
			input: COMMIT_INPUT,
			title: sourceControlMessages.timelineOpenCommit,
		}),
	);
}
