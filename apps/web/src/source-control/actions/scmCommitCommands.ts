import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import { sourceControlMessages, type MessageDescriptor } from '@orchbee/i18n';

import type { ScmPostCommit } from '../model/scm-action-button';
import type { SourceControlPickEntry } from '../types/source-control-ports';
import { gitRequestId } from '../utils/gitRequestId';
import {
	SCM_GIT_CANCELLED,
	SCM_GIT_COMPLETED,
	SCM_GIT_UNCHANGED,
	type ScmGitCommandRun,
} from './scm-git-command-run';
import type { ScmGitCommandContext } from './ScmGitCommandContext';

/** The question about the files whose unsaved text a commit leaves out. */
const UNSAVED = {
	anyway: sourceControlMessages.commitUnsavedAnyway,
	detail: sourceControlMessages.commitUnsavedDetail,
	message: sourceControlMessages.commitUnsaved,
	saveAll: sourceControlMessages.commitSaveAll,
} as const;

/** How a commit command commits; `all` stages every change first. */
interface ScmCommitOptions {
	readonly all?: boolean | undefined;
	readonly amend?: boolean | undefined;
	/** Commits though nothing changed, without the questions that decide what to commit. */
	readonly empty?: boolean | undefined;
	readonly post?: ScmPostCommit | undefined;
	readonly signoff?: boolean | undefined;
}

type ScmCommitCommandKind =
	| 'commit-all'
	| 'commit-all-amend'
	| 'commit-all-signed'
	| 'commit-amend'
	| 'commit-signed'
	| 'commit-staged'
	| 'commit-staged-amend'
	| 'commit-staged-signed'
	| 'restore-commit-template';

/** The commits that a button chooses more of: what runs after, and for an empty one its sign-off. */
type ScmChosenCommitKind = 'commit' | 'commit-empty';

type ScmChosenCommitRun = (
	context: ActionExecutionContext,
	repository: string,
	chosen: Pick<ScmCommitOptions, 'post' | 'signoff'>,
) => Promise<ActionResult<void>>;

type ScmCommitCommands = Readonly<
	Record<ScmChosenCommitKind, ScmChosenCommitRun> & Record<ScmCommitCommandKind, ScmGitCommandRun>
>;

/** VS Code's commands that commit and that fill the commit input. */
export function scmCommitCommands(
	git: ScmGitCommandContext,
	after: Readonly<Record<'push' | 'sync', ScmGitCommandRun>>,
): ScmCommitCommands {
	const { intl, model, quickInput, session } = git;

	/** The smart commit question; true when the commit stages every change, null when it stops. */
	const askSmartCommit = async (signal: AbortSignal): Promise<boolean | null> => {
		const answer = <Value extends string>(
			value: Value,
			label: MessageDescriptor,
		): SourceControlPickEntry<Value> => ({
			id: value,
			kind: 'item',
			label: intl.formatMessage(label),
			value,
		});
		const answers: SourceControlPickEntry<'always' | 'never' | 'yes'>[] = [
			answer('yes', sourceControlMessages.smartCommitYes),
			answer('always', sourceControlMessages.smartCommitAlways),
			answer('never', sourceControlMessages.smartCommitNever),
		];
		const outcome = await quickInput.pick({
			entries: answers,
			placeholder: intl.formatMessage(sourceControlMessages.smartCommitPlaceholder),
			signal,
			title: intl.formatMessage(sourceControlMessages.smartCommitTitle),
		});
		if (outcome.kind === 'cancelled') return null;
		if (outcome.value === 'never') {
			model.writeSetting('git.suggest_smart_commit', false);
			return null;
		}
		if (outcome.value === 'always') model.writeSetting('git.enable_smart_commit', true);
		return true;
	};

	/** After a commit took the input's message, the input starts over with what the next one takes. */
	const restartInput = async (repository: string, signal: AbortSignal): Promise<void> => {
		const template = await session.git.commitTemplate(repository, signal);
		model.input(repository).restart(template.kind === 'ok' ? template.value : undefined);
	};

	/**
	 * VS Code's `commitWithAnyInput` with its default settings: it asks about files with unsaved
	 * text, and stages again what it saved of the staged ones; with nothing staged, smart commit
	 * stages every change, after its question unless `git.enable_smart_commit` is on; with nothing to
	 * commit it says so and offers to commit that; an empty input leaves the message to Git's editor,
	 * a tab of the overlay, which an amend starts with the last one, apart from a rebase, which keeps
	 * the commit's own.
	 * After the commit the input starts over, and the post-commit command runs: the one asked for,
	 * else the one the button remembers. A rebase continues without one, as VS Code's `rebaseCommit`
	 * does.
	 */
	const commit = async (
		context: ActionExecutionContext,
		repository: string,
		{ all = false, amend = false, empty = false, post, signoff = false }: ScmCommitOptions,
	): Promise<ActionResult<void>> => {
		const summary = git.summaryOf(repository);
		if (summary === null) return SCM_GIT_UNCHANGED;
		const { counts, operation } = summary;
		const settings = model.state.settings;
		const merging = operation === 'merge';
		const rebasing = operation === 'rebase';
		const noStaged = counts.index === 0;
		const noUnstaged = counts.workingTree + counts.untracked === 0;
		// A merge or rebase continues as it is when its only unstaged changes are untracked files.
		const continuesUnstaged = (merging || rebasing) && counts.workingTree === 0;
		const unsaved = empty
			? ({ kind: 'kept' } as const)
			: await git.settleUnsaved(context, repository, UNSAVED);
		if (unsaved.kind === 'stopped') return SCM_GIT_CANCELLED;
		const saved = unsaved.kind === 'saved' ? unsaved.paths : [];
		// With nothing staged, VS Code stages every change once it saved the files.
		const savedAll = noStaged && saved.length > 0;
		let smartCommit = !empty && (settings.enableSmartCommit || savedAll);
		const asksSmartCommit = !noUnstaged && noStaged && !smartCommit && !all && !amend && !empty;
		if (asksSmartCommit && !continuesUnstaged) {
			if (!settings.suggestSmartCommit) return SCM_GIT_UNCHANGED;
			const staged = await askSmartCommit(context.signal);
			if (staged === null) return SCM_GIT_CANCELLED;
			smartCommit = staged;
		}
		const stageAll = all || (smartCommit && noStaged);
		const nothing = (noStaged && noUnstaged && !savedAll) || (!stageAll && noStaged);
		if (nothing && !amend && !empty && !merging && !rebasing) {
			return git.offer(repository, sourceControlMessages.commitNoChanges, {
				button: sourceControlMessages.commitEmpty,
				command: { kind: 'commit-empty', post, signoff },
				severity: 'info',
			});
		}
		const input = model.input(repository);
		const text = input.value;
		const editor = text === '' && !rebasing;
		// A press of the button or its menu chose the post-commit command, which it now remembers.
		if (post !== undefined && !rebasing) model.remember(repository, post);
		context.markCommitted();
		const mutation = {
			all: stageAll ? 'all' : 'none',
			allowEmpty: empty,
			amend,
			message: editor ? ({ kind: 'editor' } as const) : ({ kind: 'text', text } as const),
			noVerify: false,
			op: 'commit',
			repository,
			signoff,
		} as const;
		const result = await git.during(repository, 'committing', async () => {
			if (!noStaged && saved.length > 0) {
				const staging = { op: 'stage', paths: saved, repository } as const;
				const staged = await session.git.run(gitRequestId(), staging, context.signal);
				if (staged.kind === 'error') return staged;
			}
			const ran = await session.git.run(gitRequestId(), mutation, context.signal);
			if (ran.kind === 'ok' && text !== '') await restartInput(repository, context.signal);
			return ran;
		});
		// A failed commit keeps the remembered command for the next press, as VS Code's does.
		if (result.kind === 'error') return git.settle(result.error);
		if (rebasing) return SCM_GIT_COMPLETED;
		const remembered = input.remembered ?? null;
		try {
			if (remembered === null) return SCM_GIT_COMPLETED;
			const outcome = await git.during(repository, 'postCommit', () =>
				after[remembered](context, repository),
			);
			// The commit stands whatever its push or sync answers, unless that fails.
			return outcome.kind === 'failed' ? outcome : SCM_GIT_COMPLETED;
		} finally {
			model.remember(repository, undefined);
		}
	};

	const committing =
		(options: ScmCommitOptions): ScmGitCommandRun =>
		(context, repository) =>
			commit(context, repository, options);

	/** `git.restoreCommitTemplate`: the input takes the text of the file `commit.template` names. */
	const restoreCommitTemplate: ScmGitCommandRun = async (context, repository) => {
		const template = await session.git.commitTemplate(repository, context.signal);
		if (template.kind === 'error') return git.settle(template.error);
		context.markCommitted();
		model.input(repository).set(template.value.template);
		return SCM_GIT_COMPLETED;
	};

	return {
		commit,
		'commit-all': committing({ all: true }),
		'commit-all-amend': committing({ all: true, amend: true }),
		'commit-all-signed': committing({ all: true, signoff: true }),
		'commit-amend': committing({ amend: true }),
		'commit-empty': (context, repository, chosen) =>
			commit(context, repository, { ...chosen, empty: true }),
		'commit-signed': committing({ signoff: true }),
		// As in VS Code, with nothing staged Commit Staged asks and stages as Commit does.
		'commit-staged': committing({}),
		'commit-staged-amend': committing({ amend: true }),
		'commit-staged-signed': committing({ signoff: true }),
		'restore-commit-template': restoreCommitTemplate,
	};
}
