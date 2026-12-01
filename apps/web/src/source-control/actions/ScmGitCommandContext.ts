import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import { sourceControlMessages, type IntlShape, type MessageDescriptor } from '@orchbee/i18n';

import type { FileTabChangeInput } from '../../file-overlay';
import {
	filePathKey,
	type FileError,
	type FileResult,
	type FileWorkspaceSession,
	type GitMutation,
	type GitRemote,
	type GitRepositorySummary,
} from '../../file-session';
import { readGitRefs, type GitRefs } from '../model/readGitRefs';
import type { ScmGitCommand } from '../model/scm-git-command';
import { scmRemoteOperationsOf } from '../model/scmRemoteOperationsOf';
import type { ScmLocalActivity, SourceControlModel } from '../model/SourceControlModel';
import type {
	SourceControlNotifications,
	SourceControlPickEntry,
	SourceControlPickRequest,
	SourceControlQuestions,
	SourceControlQuickInput,
	SourceControlUnsavedFiles,
	SourceControlWorktrees,
} from '../types/source-control-ports';
import { gitRequestId } from '../utils/gitRequestId';
import { pickUntilFailed } from '../utils/pickUntilFailed';
import { tellGitFailure } from '../utils/tellGitFailure';
import { SCM_GIT_CANCELLED, SCM_GIT_COMPLETED, SCM_GIT_UNCHANGED } from './scm-git-command-run';

/** A question that an answer can keep from being asked again, in every Workspace. */
interface ScmKeptQuestion {
	readonly asks: () => boolean;
	readonly stopAsking: () => void;
}

interface ScmGitCommandContextOptions {
	/** Whether a push without upstream publishes: VS Code's `git.confirmBranchPublish`. */
	readonly branchPublishQuestion: ScmKeptQuestion;
	/** Discards a repository's changes after VS Code's question; false when they stay. */
	readonly discardAll: (repository: string) => Promise<boolean>;
	readonly intl: IntlShape;
	readonly model: SourceControlModel;
	readonly notifications: SourceControlNotifications;
	/** Opens what a command shows as a preview tab, with the keys. */
	readonly openChange: (
		context: ActionExecutionContext,
		change: FileTabChangeInput,
	) => Promise<ActionResult<void>>;
	readonly questions: SourceControlQuestions;
	readonly quickInput: SourceControlQuickInput;
	/** Whether a branch that looks rebased is pulled into: VS Code's `git.ignoreRebaseWarning`. */
	readonly rebasedBranchQuestion: ScmKeptQuestion;
	/** Runs another Git command of a repository, which a notice offered. */
	readonly runCommand: (repository: string, command: ScmGitCommand) => void;
	readonly session: FileWorkspaceSession;
	readonly unsavedFiles: SourceControlUnsavedFiles;
	/** Null where the Workspace's machine has no worktree flows. */
	readonly worktrees: SourceControlWorktrees | null;
}

/** An activity this window may run several times at once in a repository. */
type ScmCountedActivity = Exclude<keyof ScmLocalActivity, 'checkingOut'>;

function activityChange(kind: ScmCountedActivity, value: boolean): Partial<ScmLocalActivity> {
	switch (kind) {
		case 'committing':
			return { committing: value };
		case 'postCommit':
			return { postCommit: value };
		case 'running':
			return { running: value };
		case 'syncing':
			return { syncing: value };
	}
}

/** The words of VS Code's question about files whose unsaved text a command leaves out. */
interface ScmUnsavedWording {
	/** The answer that leaves the unsaved text out. */
	readonly anyway: MessageDescriptor;
	readonly detail: MessageDescriptor;
	readonly message: MessageDescriptor;
	/** The answer that saves the files first, the primary one. */
	readonly saveAll: MessageDescriptor;
}

/** The changes VS Code's Git counts as operations on a remote. */
const REMOTE_OPERATIONS: ReadonlySet<GitMutation['op']> = new Set([
	'branch-delete-remote',
	'fetch',
	'pull',
	'push',
	'sync',
	'tag-delete-remote',
]);

/** How the question about unsaved files ended; `kept` when nothing was saved, or had to be. */
type ScmUnsavedOutcome =
	| { readonly kind: 'kept' | 'stopped' }
	| { readonly kind: 'saved'; readonly paths: readonly string[] };

/** What a pick ended with: the item picked, or what the command reports without one. */
type ScmPicked<Value> =
	| { readonly kind: 'ended'; readonly result: ActionResult<void> }
	| { readonly kind: 'picked'; readonly value: Value };

/**
 * What the Git commands share while the view shows a Workspace: the repositories' state, the changes
 * they run with what each shows meanwhile, and how they ask and tell.
 */
export class ScmGitCommandContext {
	readonly branchPublishQuestion: ScmKeptQuestion;
	readonly discardAll: (repository: string) => Promise<boolean>;
	readonly intl: IntlShape;
	readonly model: SourceControlModel;
	readonly openChange: ScmGitCommandContextOptions['openChange'];
	readonly quickInput: SourceControlQuickInput;
	readonly rebasedBranchQuestion: ScmKeptQuestion;
	readonly session: FileWorkspaceSession;
	readonly unsavedFiles: SourceControlUnsavedFiles;
	readonly worktrees: SourceControlWorktrees | null;
	readonly #notifications: SourceControlNotifications;
	readonly #questions: SourceControlQuestions;
	readonly #runCommand: (repository: string, command: ScmGitCommand) => void;
	/** How many of each activity this window runs in each repository, which its controls show. */
	readonly #running = new Map<string, Record<ScmCountedActivity, number>>();

	constructor(options: ScmGitCommandContextOptions) {
		this.branchPublishQuestion = options.branchPublishQuestion;
		this.discardAll = options.discardAll;
		this.intl = options.intl;
		this.model = options.model;
		this.openChange = options.openChange;
		this.quickInput = options.quickInput;
		this.rebasedBranchQuestion = options.rebasedBranchQuestion;
		this.session = options.session;
		this.unsavedFiles = options.unsavedFiles;
		this.worktrees = options.worktrees;
		this.#notifications = options.notifications;
		this.#questions = options.questions;
		this.#runCommand = options.runCommand;
	}

	summaryOf(repository: string): GitRepositorySummary | null {
		return (
			this.model.state.repositories.find(({ summary }) => summary.repository === repository)
				?.summary ?? null
		);
	}

	tell(
		message: MessageDescriptor,
		severity: 'error' | 'info' | 'warning',
		values?: Record<string, string>,
	): ActionResult<void> {
		void this.#notifications.notify({
			message: this.intl.formatMessage(message, values),
			severity,
		});
		return SCM_GIT_UNCHANGED;
	}

	/** Tells something, with a button that runs another command of the repository. */
	offer(
		repository: string,
		message: MessageDescriptor,
		{
			button,
			command,
			severity,
		}: {
			readonly button: MessageDescriptor;
			readonly command: ScmGitCommand;
			readonly severity: 'info' | 'warning';
		},
	): ActionResult<void> {
		void this.#notifications
			.notify({
				buttons: [this.intl.formatMessage(button)],
				message: this.intl.formatMessage(message),
				severity,
			})
			.then((answer) => {
				if (answer.kind === 'chosen') this.#runCommand(repository, command);
			});
		return SCM_GIT_UNCHANGED;
	}

	/** VS Code's warning with answers; the index of the one chosen, or null once it is closed. */
	async warn(
		context: ActionExecutionContext,
		message: string,
		answers: readonly MessageDescriptor[],
	): Promise<number | null> {
		const answer = await this.#notifications.notify({
			buttons: answers.map((each) => this.intl.formatMessage(each)),
			message,
			severity: 'warning',
			signal: context.signal,
		});
		return answer.kind === 'chosen' ? answer.index : null;
	}

	/**
	 * Reports a failure, told in VS Code's words. Every Git change follows its Action's commit point,
	 * so a cancellation that stops one leaves what ran unknown: the Action fails rather than cancels,
	 * and nobody is told.
	 */
	settle(error: FileError): ActionResult<void> {
		tellGitFailure(this.#notifications, this.intl, this.session.workspaceId, error);
		return { failure: { code: error.code }, kind: 'failed' };
	}

	completed(result: FileResult<unknown>): ActionResult<void> {
		return result.kind === 'ok' ? SCM_GIT_COMPLETED : this.settle(result.error);
	}

	/** Shows an activity in the repository while `run` lasts. */
	async during<Result>(
		repository: string,
		kind: ScmCountedActivity,
		run: () => Promise<Result>,
	): Promise<Result> {
		let counts = this.#running.get(repository);
		if (counts === undefined) {
			counts = { committing: 0, postCommit: 0, running: 0, syncing: 0 };
			this.#running.set(repository, counts);
		}
		counts[kind] += 1;
		if (counts[kind] === 1) this.model.setActivity(repository, activityChange(kind, true));
		try {
			return await run();
		} finally {
			counts[kind] -= 1;
			if (counts[kind] === 0) this.model.setActivity(repository, activityChange(kind, false));
		}
	}

	/** Shows in the repository that it checks out what the label names while `run` lasts. */
	async checkingOut<Result>(
		repository: string,
		label: string,
		run: () => Promise<Result>,
	): Promise<Result> {
		this.model.setActivity(repository, { checkingOut: label });
		try {
			return await run();
		} finally {
			this.model.setActivity(repository, { checkingOut: null });
		}
	}

	/** Runs a change, which shows the activity given in its repository meanwhile. */
	async run(
		context: ActionExecutionContext,
		mutation: Extract<GitMutation, { readonly repository: string }>,
		activity: 'running' | 'syncing' | null = null,
	): Promise<FileResult<unknown>> {
		context.markCommitted();
		const { git } = this.session;
		const run = () => git.run(gitRequestId(), mutation, context.signal);
		const result = await (activity === null
			? run()
			: this.during(mutation.repository, activity, run));
		if (result.kind === 'ok' && REMOTE_OPERATIONS.has(mutation.op)) {
			scmRemoteOperationsOf(git).ran(mutation.repository);
		}
		return result;
	}

	/** The repository's remotes as they are now: one added in a terminal counts at once. */
	async readRemotes(
		repository: string,
		signal: AbortSignal,
	): Promise<FileResult<readonly GitRemote[]>> {
		const result = await this.session.git.refs({ repository }, signal);
		return result.kind === 'ok' ? { kind: 'ok', value: result.value.remotes } : result;
	}

	/** Every reference as it is now, the newest commits' first, with the remotes. */
	readRefs(repository: string, signal: AbortSignal): Promise<FileResult<GitRefs>> {
		return readGitRefs(this.session.git, { details: true, repository }, signal);
	}

	/**
	 * Asks with a pick whose items Git finds while it shows, as VS Code's busy quick picks do. A null
	 * value is an item that only says something, and a failure to find them ends the pick, told.
	 */
	async pickLoaded<Value>(
		context: ActionExecutionContext,
		request: Pick<SourceControlPickRequest<Value | null>, 'placeholder'>,
		load: (
			signal: AbortSignal,
		) => Promise<FileResult<readonly SourceControlPickEntry<Value | null>[]>>,
	): Promise<ScmPicked<Value>> {
		return this.pickUntilFailed<Value>(context, (signal, fail) =>
			this.quickInput.pick<Value | null>({
				...request,
				entries: [],
				load: async (loading) => {
					const found = await load(loading);
					if (found.kind === 'ok') return found.value;
					fail(found.error);
					return [];
				},
				signal,
			}),
		);
	}

	/** Runs a pick that ends, told, once `fail` says that what it needs could not be read. */
	async pickUntilFailed<Value>(
		context: ActionExecutionContext,
		pick: (
			signal: AbortSignal,
			fail: (error: FileError) => void,
		) => ReturnType<typeof this.quickInput.pick<Value | null>>,
	): Promise<ScmPicked<Value>> {
		const end = await pickUntilFailed(context.signal, pick);
		if (end.kind === 'ended') {
			const { error } = end;
			return { kind: 'ended', result: error === null ? SCM_GIT_CANCELLED : this.settle(error) };
		}
		return end.value === null
			? { kind: 'ended', result: SCM_GIT_CANCELLED }
			: { kind: 'picked', value: end.value };
	}

	/** A pick's item that only says something, as that there is nothing to pick. */
	sayingEntry(
		message: MessageDescriptor,
		values?: Record<string, string>,
	): SourceControlPickEntry<null> {
		return {
			icon: { kind: 'product', name: 'info' },
			id: '',
			kind: 'item',
			label: this.intl.formatMessage(message, values),
			value: null,
		};
	}

	/** VS Code's modal question; the index of the answer, or null for Cancel. */
	ask(
		context: ActionExecutionContext,
		message: string,
		answers: readonly MessageDescriptor[],
		detail = '',
	): Promise<number | null> {
		return this.#questions.ask(
			{
				answers: answers.map((answer) => this.intl.formatMessage(answer)),
				cancel: this.intl.formatMessage(sourceControlMessages.questionCancel),
				detail,
				message,
			},
			context.signal,
		);
	}

	/**
	 * VS Code's question about a repository's files with unsaved text, which the command would leave
	 * out; with something staged, only about the staged files.
	 */
	async settleUnsaved(
		context: ActionExecutionContext,
		repository: string,
		{ anyway, detail, message, saveAll }: ScmUnsavedWording,
	): Promise<ScmUnsavedOutcome> {
		const { repositories, rules } = this.model.state;
		if (rules === null) return { kind: 'kept' };
		const { workspaceId } = this.session;
		const unsaved = this.unsavedFiles.list(workspaceId, repository, rules);
		const state = repositories.find(({ summary }) => summary.repository === repository);
		const staged = state?.groups?.index ?? [];
		const keys = new Set(staged.map(({ path }) => filePathKey(path, rules)));
		const paths =
			staged.length === 0 ? unsaved : unsaved.filter((path) => keys.has(filePathKey(path, rules)));
		const [first] = paths;
		if (first === undefined) return { kind: 'kept' };
		const values = {
			count: paths.length,
			name: first.slice(first.lastIndexOf(rules.separator) + 1),
		};
		const answer = await this.ask(
			context,
			this.intl.formatMessage(message, values),
			[saveAll, anyway],
			this.intl.formatMessage(detail, values),
		);
		if (answer === null) return { kind: 'stopped' };
		if (answer !== 0) return { kind: 'kept' };
		await this.unsavedFiles.save(workspaceId, paths, rules);
		return { kind: 'saved', paths };
	}

	/**
	 * VS Code's modal question answered OK or OK, Don’t Show Again, as a pick that shows the question
	 * where its filter would be; null when dismissed.
	 */
	async confirm(
		question: string,
		again: MessageDescriptor,
		signal: AbortSignal,
	): Promise<'again' | 'ok' | null> {
		const answers: SourceControlPickEntry<'again' | 'ok'>[] = [
			{
				id: 'ok',
				kind: 'item',
				label: this.intl.formatMessage(sourceControlMessages.remoteOk),
				value: 'ok',
			},
			{ id: 'again', kind: 'item', label: this.intl.formatMessage(again), value: 'again' },
		];
		const outcome = await this.quickInput.pick({
			entries: answers,
			placeholder: question,
			signal,
			title: question,
		});
		return outcome.kind === 'accepted' ? outcome.value : null;
	}
}
