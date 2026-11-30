import {
	createTypedActionRuntime,
	defineAction,
	type ActionAvailability,
	type ActionDisposable,
	type ActionExecution,
	type ActionInvocationSource,
	type ActionResult,
	type ActionRuntime,
	type ActionScope,
	type ActionSignature,
	type TypedActionRuntime,
} from '@orchbee/actions';
import type { IntlShape, MessageDescriptor } from '@orchbee/i18n';
import { z } from 'zod';

import type { FileWorkspaceSession } from '../../file-session';
import type { ScmPostCommit } from '../model/scm-action-button';
import { scmActivity } from '../model/scmActivity';
import type { SourceControlModel } from '../model/SourceControlModel';
import type {
	SourceControlGitSessions,
	SourceControlNotifications,
	SourceControlQuickInput,
} from '../types/source-control-ports';
import { runWithSessionKept } from '../utils/runWithSessionKept';
import {
	SCM_GIT_COMMAND_TITLES,
	type ScmGitCommand,
	type ScmGitCommandKind,
} from '../model/scm-git-command';
import { SCM_GIT_CATEGORY } from './scm-action-categories';
import { scmActionInput } from './scmActionInput';
import { scmCommitCommands } from './scmCommitCommands';
import type { ScmGitCommandRun } from './scm-git-command-run';
import { ScmGitCommandContext, type ScmGitMemory } from './ScmGitCommandContext';
import { scmRemoteCommands } from './scmRemoteCommands';

type ScmGitActionId = `source-control.${ScmGitCommandKind}`;

interface ScmGitActionInput {
	/** What runs after a commit; absent, what the action button remembers, as for Accept Input. */
	readonly post?: ScmPostCommit | undefined;
	readonly repository: string;
}

type ScmGitActionCatalog = { readonly [Id in ScmGitActionId]: ActionSignature<ScmGitActionInput> };

const GIT_INPUT = scmActionInput<ScmGitActionInput>(
	'ScmGitActionInput',
	'expected-source-control-git-input',
	z.object({
		post: z.enum(['push', 'sync']).nullable().optional(),
		repository: z.string().min(1),
	}),
);

// A second press of the same command in a repository is turned away while the first runs, as VS
// Code's button disables meanwhile; different commands queue in the backend, one write at a time.
const REPOSITORY_EXECUTION = {
	concurrency: 'reject-duplicate',
	concurrencyKey: ({ repository }: ScmGitActionInput) => repository,
	mode: 'foreground',
} as const;

const DISABLED: ActionAvailability = { kind: 'disabled' };
const ENABLED: ActionAvailability = { kind: 'enabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };

/** What the Git Actions work with while the view shows a Workspace. */
interface ScmGitActionsOptions {
	readonly gitSessions: SourceControlGitSessions;
	readonly intl: IntlShape;
	readonly model: SourceControlModel;
	readonly notifications: SourceControlNotifications;
	readonly quickInput: SourceControlQuickInput;
	readonly session: FileWorkspaceSession;
}

function registerGitActions(
	typed: TypedActionRuntime<ScmGitActionCatalog>,
	scope: ActionScope,
	memory: ScmGitMemory,
	{ gitSessions, intl, model, notifications, quickInput, session }: ScmGitActionsOptions,
): ActionDisposable {
	const git = new ScmGitCommandContext({
		intl,
		memory,
		model,
		notifications,
		quickInput,
		session,
	});
	const remote = scmRemoteCommands(git);
	const { commit, ...committing } = scmCommitCommands(git, remote);
	const runs: Readonly<Record<Exclude<ScmGitCommandKind, 'commit'>, ScmGitCommandRun>> = {
		...committing,
		...remote,
	};
	// VS Code's `operationInProgress` disables its Git commands while a commit, pull, push or sync
	// runs; here that holds per repository, for one from any window and for this window's own.
	const availability = (kind: ScmGitCommandKind, repository: string): ActionAvailability => {
		const summary = git.summaryOf(repository);
		if (summary === null) return HIDDEN;
		const running = scmActivity(summary.busy, model.state.activity.get(repository));
		if (running.committing || running.postCommit || running.syncing) return DISABLED;
		const template = model.input(repository).commitTemplate;
		return kind === 'restore-commit-template' && template === '' ? DISABLED : ENABLED;
	};
	// A commit's message stays open as long as the person likes, and a push may take its time, whichever
	// Workspace shows then.
	const kept = (run: () => Promise<ActionResult<void>>): Promise<ActionResult<void>> =>
		runWithSessionKept(gitSessions, session, run);
	const register = (
		kind: ScmGitCommandKind,
		run: (
			context: Parameters<ScmGitCommandRun>[0],
			input: ScmGitActionInput,
		) => Promise<ActionResult<void>>,
	): ActionDisposable =>
		typed.register(
			scope,
			defineAction({
				category: SCM_GIT_CATEGORY,
				execution: REPOSITORY_EXECUTION,
				getAvailability: (_context, { repository }) => availability(kind, repository),
				handler: { execute: (context, input) => kept(() => run(context, input)) },
				// VS Code parity: the `git` command of the same name.
				id: `source-control.${kind}`,
				input: GIT_INPUT,
				title: SCM_GIT_COMMAND_TITLES[kind],
			}),
		);
	const registrations = [
		register('commit', (context, { post, repository }) => commit(context, repository, post)),
	];
	let kind: keyof typeof runs;
	for (kind in runs) {
		const run = runs[kind];
		registrations.push(register(kind, (context, { repository }) => run(context, repository)));
	}
	return {
		dispose: () => {
			for (const registration of registrations) registration.dispose();
		},
	};
}

/** What the view's controls run in a repository: the commit input, its button and the menus. */
export interface ScmGitCommands {
	/** Whether the command can run in the repository now, which its menu row shows. */
	enabled(repository: string, command: ScmGitCommand): boolean;
	/** A command's title, the label of its menu row. */
	title(command: ScmGitCommand): MessageDescriptor;
	run(repository: string, command: ScmGitCommand, source: ActionInvocationSource): ActionExecution;
}

/** The Git Actions of a repository in one catalog of a runtime. */
interface ScmGitActions {
	readonly commands: ScmGitCommands;
	register(options: ScmGitActionsOptions): ActionDisposable;
}

/**
 * VS Code's Git commands of a repository: its commits with smart commit and the post-commit
 * command, Restore Commit Template, Push, which offers to publish a branch without upstream,
 * Publish Branch, Sync with its question, Pull and Fetch. A second press of a command in a
 * repository is turned away while the first runs.
 */
export function scmGitActions(runtime: ActionRuntime, scope: ActionScope): ScmGitActions {
	const typed = createTypedActionRuntime<ScmGitActionCatalog>(runtime);
	const memory: ScmGitMemory = { confirmBranchPublish: true };
	const input = (repository: string, command: ScmGitCommand): ScmGitActionInput =>
		command.kind === 'commit' ? { post: command.post, repository } : { repository };
	return {
		commands: {
			enabled: (repository, command) =>
				typed.resolveAction(`source-control.${command.kind}`, input(repository, command), {
					scope,
					source: 'menu',
				})?.availability.kind === 'enabled',
			run: (repository, command, source) =>
				typed.execute(`source-control.${command.kind}`, input(repository, command), {
					scope,
					source,
				}),
			title: (command) => SCM_GIT_COMMAND_TITLES[command.kind],
		},
		register: (options) => registerGitActions(typed, scope, memory, options),
	};
}
