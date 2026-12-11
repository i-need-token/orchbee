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

import type { FileRecordStorage, FileWorkspaceSession } from '../../file-session';
import type { ScmPostCommit } from '../model/scm-action-button';
import { scmActivity } from '../model/scmActivity';
import {
	isSourceControlQuestionAnswered,
	keepSourceControlQuestionAnswered,
	type SourceControlQuestion,
} from '../model/source-control-questions-storage';
import type { SourceControlModel } from '../model/SourceControlModel';
import type {
	SourceControlGitSessions,
	SourceControlNotifications,
	SourceControlQuestions,
	SourceControlQuickInput,
	SourceControlUnsavedFiles,
	SourceControlWorktrees,
} from '../types/source-control-ports';
import { runWithSessionKept } from '../utils/runWithSessionKept';
import {
	SCM_GIT_COMMAND_TITLES,
	SCM_GIT_HISTORY_COMMANDS,
	scmGitActionId,
	type ScmGitCommand,
	type ScmGitCommandKind,
} from '../model/scm-git-command';
import { SCM_GIT_CATEGORY } from './scm-action-categories';
import { scmActionInput } from './scmActionInput';
import { scmBranchCommands } from './scmBranchCommands';
import { scmCheckoutCommands } from './scmCheckoutCommands';
import { scmCommitCommands } from './scmCommitCommands';
import type { ScmGitCommandRun } from './scm-git-command-run';
import { openScmTab } from './openScmTab';
import { ScmGitCommandContext } from './ScmGitCommandContext';
import {
	registerScmGraphGitActions,
	scmGraphGitCommands,
	type ScmGraphGitActionCatalog,
	type ScmGraphGitCommands,
} from './scm-graph-git-actions';
import { scmGraphGitRuns } from './scmGraphGitRuns';
import { scmRemoteCommands } from './scmRemoteCommands';
import { scmRemoteListCommands } from './scmRemoteListCommands';
import { scmStashCommands } from './scmStashCommands';
import { scmTagCommands } from './scmTagCommands';
import { scmWorktreeCommands, type ScmWorktreeCommandKind } from './scmWorktreeCommands';

interface ScmGitActionInput {
	/** What runs after a commit; absent, what the action button remembers, as for Accept Input. */
	readonly post?: ScmPostCommit | undefined;
	readonly repository: string;
	readonly signoff?: boolean | undefined;
}

/** Every Git command takes the same input, so one signature stands for all of them. */
interface ScmGitActionCatalog {
	readonly [id: ReturnType<typeof scmGitActionId>]: ActionSignature<ScmGitActionInput>;
}

const GIT_INPUT = scmActionInput<ScmGitActionInput>(
	'ScmGitActionInput',
	'expected-source-control-git-input',
	z.object({
		post: z.enum(['push', 'sync']).nullable().optional(),
		repository: z.string().min(1),
		signoff: z.boolean().optional(),
	}),
);

function gitInput(repository: string, { post, signoff }: ScmGitCommand): ScmGitActionInput {
	return { post, repository, signoff };
}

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
	/** Discards a repository's changes after VS Code's question; false when they stay. */
	readonly discardAll: (repository: string) => Promise<boolean>;
	readonly gitSessions: SourceControlGitSessions;
	readonly intl: IntlShape;
	readonly model: SourceControlModel;
	readonly notifications: SourceControlNotifications;
	readonly questions: SourceControlQuestions;
	readonly quickInput: SourceControlQuickInput;
	readonly session: FileWorkspaceSession;
	readonly storage: FileRecordStorage | undefined;
	readonly unsavedFiles: SourceControlUnsavedFiles;
	/** Orchbee's worktree flows; null where the Workspace's machine has none. */
	readonly worktrees: SourceControlWorktrees | null;
}

/** Whether this Git can stash only what is staged, as VS Code checks before it offers it. */
function gitStashesStaged(version: string | null): boolean {
	const [major = 0, minor = 0] = (version ?? '').split('.').map(Number);
	return major > 2 || (major === 2 && minor >= 35);
}

/** What lasts while the view does, whichever Workspace it shows. */
interface ScmGitMemory {
	/** The questions answered for good, which the storage may not keep. */
	readonly answered: Set<SourceControlQuestion>;
}

/** The typed adapters the Git Actions are registered and run through, one per catalog. */
interface ScmGitRuntimes {
	readonly graph: TypedActionRuntime<ScmGraphGitActionCatalog>;
	readonly typed: TypedActionRuntime<ScmGitActionCatalog>;
}

function registerGitActions(
	runtime: ActionRuntime,
	{ graph, typed }: ScmGitRuntimes,
	scope: ActionScope,
	memory: ScmGitMemory,
	options: ScmGitActionsOptions,
): ActionDisposable {
	const { gitSessions, model, session, storage, worktrees } = options;
	const keptQuestion = (question: SourceControlQuestion) => ({
		asks: () =>
			!memory.answered.has(question) && !isSourceControlQuestionAnswered(storage, question),
		stopAsking: () => {
			memory.answered.add(question);
			keepSourceControlQuestionAnswered(storage, question);
		},
	});
	const git = new ScmGitCommandContext({
		...options,
		branchPublishQuestion: keptQuestion('branch-publish'),
		openChange: (context, change) =>
			openScmTab(runtime, scope, context, {
				change,
				focus: true,
				preview: true,
				terminal: session.terminal,
				workspaceId: session.workspaceId,
			}),
		rebasedBranchQuestion: keptQuestion('rebased-branch'),
		runCommand: (repository, command) => {
			typed.execute(scmGitActionId(command.kind), gitInput(repository, command), {
				scope,
				source: 'button',
			});
		},
	});
	const remotes = scmRemoteListCommands(git);
	const remote = scmRemoteCommands(git, remotes.addRemote);
	const stashes = scmStashCommands(git);
	const checkouts = scmCheckoutCommands(git, {
		popLatest: stashes['stash-pop-latest'],
		stashAll: stashes['stash-include-untracked'],
	});
	const branches = scmBranchCommands(git);
	const tags = scmTagCommands(git);
	const worktreeRuns = scmWorktreeCommands(git);
	const { commit, 'commit-empty': commitEmpty, ...committing } = scmCommitCommands(git, remote);
	const refresh: ScmGitCommandRun = async (context, repository) =>
		git.completed(await session.git.refresh(repository, context.signal));
	const runs: Readonly<
		Record<
			Exclude<ScmGitCommandKind, 'commit' | 'commit-empty' | ScmWorktreeCommandKind>,
			ScmGitCommandRun
		>
	> = {
		...branches.runs,
		...checkouts.runs,
		...committing,
		...remote,
		...remotes.runs,
		refresh,
		...stashes,
		...tags.runs,
	};
	// VS Code's `operationInProgress` disables its Git commands while a commit, checkout, pull, push
	// or sync runs; here that holds per repository, for one from any window and for this window's own.
	const availability = (kind: ScmGitCommandKind, repository: string): ActionAvailability => {
		const summary = git.summaryOf(repository);
		if (summary === null) return HIDDEN;
		if (kind === 'refresh') return ENABLED;
		if (SCM_GIT_HISTORY_COMMANDS.has(kind) && !session.capabilities.has('files-history')) {
			return HIDDEN;
		}
		if (kind === 'create-worktree' || kind === 'delete-worktree' || kind === 'open-worktree') {
			const linked = summary.commonDirectory !== null;
			const offered = kind === 'create-worktree' ? !linked : linked;
			if (worktrees === null || !offered) return HIDDEN;
			const { rules } = model.state;
			if (
				kind === 'delete-worktree' &&
				(rules === null || !worktrees.removable(repository, rules))
			) {
				return DISABLED;
			}
		}
		const { version } = model.state.workspace.summary?.git ?? { version: null };
		if (kind === 'stash-staged' && !gitStashesStaged(version)) return HIDDEN;
		const {
			checkingOut,
			committing: commits,
			postCommit,
			syncing,
		} = scmActivity(summary.busy, model.state.activity.get(repository));
		if (checkingOut !== null || commits || postCommit || syncing) return DISABLED;
		if (kind === 'rebase-abort' && summary.operation !== 'rebase') return DISABLED;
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
				handler: { execute: run },
				// VS Code parity: the `git` command of the same name.
				id: scmGitActionId(kind),
				input: GIT_INPUT,
				title: SCM_GIT_COMMAND_TITLES[kind],
			}),
		);
	const registrations = [
		register('commit', (context, { repository, ...chosen }) =>
			kept(() => commit(context, repository, chosen)),
		),
		register('commit-empty', (context, { repository, ...chosen }) =>
			kept(() => commitEmpty(context, repository, chosen)),
		),
	];
	let kind: keyof typeof runs;
	for (kind in runs) {
		const run = runs[kind];
		registrations.push(
			register(kind, (context, { repository }) => kept(() => run(context, repository))),
		);
	}
	// The Workbench's flows outlast the view themselves, and a kept session would hold the folder that
	// a deletion removes.
	let flow: ScmWorktreeCommandKind;
	for (flow in worktreeRuns) {
		const run = worktreeRuns[flow];
		registrations.push(register(flow, (context, { repository }) => run(context, repository)));
	}
	registrations.push(
		registerScmGraphGitActions(graph, scope, {
			availability: (repository) => availability('checkout', repository),
			kept,
			runs: scmGraphGitRuns(git, { branches, checkouts, tags }),
		}),
	);
	return {
		dispose: () => {
			for (const registration of registrations) registration.dispose();
		},
	};
}

/** What the view's controls run in a repository: the commit input, its button and the menus. */
export interface ScmGitCommands {
	/** Whether the command can run in the repository now, which its menu row shows. */
	availability(repository: string, command: ScmGitCommand): 'disabled' | 'enabled' | 'hidden';
	/** What the graph's menu runs on a commit. */
	readonly graph: ScmGraphGitCommands;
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
 * command; its branches, tags, stashes and remotes; and what reaches a remote, such as Push, which
 * offers to publish a branch without upstream, and Sync with its question. A second press of a
 * command in a repository is turned away while the first runs.
 */
export function scmGitActions(runtime: ActionRuntime, scope: ActionScope): ScmGitActions {
	const typed = createTypedActionRuntime<ScmGitActionCatalog>(runtime);
	const graph = createTypedActionRuntime<ScmGraphGitActionCatalog>(runtime);
	const memory: ScmGitMemory = { answered: new Set() };
	return {
		commands: {
			availability: (repository, command) => {
				const resolved = typed.resolveAction(
					scmGitActionId(command.kind),
					gitInput(repository, command),
					{ scope, source: 'menu' },
				);
				const kind = resolved?.availability.kind ?? 'hidden';
				return kind === 'enabled' || kind === 'hidden' ? kind : 'disabled';
			},
			graph: scmGraphGitCommands(graph, scope),
			run: (repository, command, source) =>
				typed.execute(scmGitActionId(command.kind), gitInput(repository, command), {
					scope,
					source,
				}),
			title: (command) => SCM_GIT_COMMAND_TITLES[command.kind],
		},
		register: (options) => registerGitActions(runtime, { graph, typed }, scope, memory, options),
	};
}
