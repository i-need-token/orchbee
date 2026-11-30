import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import { sourceControlMessages, type IntlShape, type MessageDescriptor } from '@orchbee/i18n';

import type {
	FileError,
	FileResult,
	FileWorkspaceSession,
	GitMutation,
	GitRemote,
	GitRepositorySummary,
} from '../../file-session';
import type { ScmLocalActivity, SourceControlModel } from '../model/SourceControlModel';
import type {
	SourceControlNotifications,
	SourceControlPickEntry,
	SourceControlQuickInput,
} from '../types/source-control-ports';
import { gitFailureNotice } from '../utils/gitFailureNotice';
import { gitRequestId } from '../utils/gitRequestId';
import { SCM_GIT_COMPLETED, SCM_GIT_UNCHANGED } from './scm-git-command-run';

/** What lasts while the view does, whichever Workspace it shows, as VS Code's global state lasts. */
export interface ScmGitMemory {
	/** VS Code's `confirmBranchPublish`: a push without upstream asks before it publishes. */
	confirmBranchPublish: boolean;
}

interface ScmGitCommandContextOptions {
	readonly intl: IntlShape;
	readonly memory: ScmGitMemory;
	readonly model: SourceControlModel;
	readonly notifications: SourceControlNotifications;
	readonly quickInput: SourceControlQuickInput;
	readonly session: FileWorkspaceSession;
}

function activityChange(kind: keyof ScmLocalActivity, value: boolean): Partial<ScmLocalActivity> {
	switch (kind) {
		case 'committing':
			return { committing: value };
		case 'postCommit':
			return { postCommit: value };
		case 'syncing':
			return { syncing: value };
	}
}

/**
 * What the Git commands share while the view shows a Workspace: the repositories' state, the changes
 * they run with what each shows meanwhile, and how they ask and tell.
 */
export class ScmGitCommandContext {
	readonly intl: IntlShape;
	readonly memory: ScmGitMemory;
	readonly model: SourceControlModel;
	readonly quickInput: SourceControlQuickInput;
	readonly session: FileWorkspaceSession;
	readonly #notifications: SourceControlNotifications;
	/** How many of each activity this window runs in each repository, which its controls show. */
	readonly #running = new Map<string, Record<keyof ScmLocalActivity, number>>();

	constructor(options: ScmGitCommandContextOptions) {
		this.intl = options.intl;
		this.memory = options.memory;
		this.model = options.model;
		this.quickInput = options.quickInput;
		this.session = options.session;
		this.#notifications = options.notifications;
	}

	summaryOf(repository: string): GitRepositorySummary | null {
		return (
			this.model.state.repositories.find(({ summary }) => summary.repository === repository)
				?.summary ?? null
		);
	}

	tell(
		message: MessageDescriptor,
		severity: 'info' | 'warning',
		values?: Record<string, string>,
	): ActionResult<void> {
		void this.#notifications.notify({
			message: this.intl.formatMessage(message, values),
			severity,
		});
		return SCM_GIT_UNCHANGED;
	}

	/**
	 * Reports a failure, told in VS Code's words. Every Git change follows its Action's commit point,
	 * so a cancellation that stops one leaves what ran unknown: the Action fails rather than cancels,
	 * and nobody is told.
	 */
	settle(error: FileError): ActionResult<void> {
		if (error.code !== 'cancelled') {
			void this.#notifications.notify(gitFailureNotice(this.intl, error));
		}
		return { failure: { code: error.code }, kind: 'failed' };
	}

	completed(result: FileResult<unknown>): ActionResult<void> {
		return result.kind === 'ok' ? SCM_GIT_COMPLETED : this.settle(result.error);
	}

	/** Shows an activity in the repository while `run` lasts. */
	async during<Result>(
		repository: string,
		kind: keyof ScmLocalActivity,
		run: () => Promise<Result>,
	): Promise<Result> {
		let counts = this.#running.get(repository);
		if (counts === undefined) {
			counts = { committing: 0, postCommit: 0, syncing: 0 };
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

	/** Runs a change, which shows the activity given in its repository meanwhile. */
	async run(
		context: ActionExecutionContext,
		mutation: Extract<GitMutation, { readonly repository: string }>,
		activity: 'syncing' | null = null,
	): Promise<FileResult<unknown>> {
		context.markCommitted();
		const run = () => this.session.git.run(gitRequestId(), mutation, context.signal);
		return activity === null ? run() : this.during(mutation.repository, activity, run);
	}

	/** The repository's remotes as they are now: one added in a terminal counts at once. */
	async readRemotes(
		repository: string,
		signal: AbortSignal,
	): Promise<FileResult<readonly GitRemote[]>> {
		const result = await this.session.git.refs({ repository }, signal);
		return result.kind === 'ok' ? { kind: 'ok', value: result.value.remotes } : result;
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
