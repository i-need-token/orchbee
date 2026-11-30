import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import { sourceControlMessages, type MessageDescriptor } from '@orchbee/i18n';

import type { GitStash } from '../../file-session';
import { readGitStashes } from '../model/readGitStashes';
import type { SourceControlPickEntry } from '../types/source-control-ports';
import { scmRelativeTime } from '../utils/scmRelativeTime';
import {
	SCM_GIT_CANCELLED,
	SCM_GIT_COMPLETED,
	SCM_GIT_UNCHANGED,
	type ScmGitCommandRun,
} from './scm-git-command-run';
import type { ScmGitCommandContext } from './ScmGitCommandContext';

type ScmStashCommands = Readonly<
	Record<
		| 'stash'
		| 'stash-apply'
		| 'stash-apply-latest'
		| 'stash-drop'
		| 'stash-drop-all'
		| 'stash-include-untracked'
		| 'stash-pop'
		| 'stash-pop-latest'
		| 'stash-staged'
		| 'stash-view',
		ScmGitCommandRun
	>
>;

/** What a stash takes besides the tracked changes. */
interface ScmStashOptions {
	readonly staged?: boolean;
	readonly untracked?: boolean;
}

/** What Git says when a repository without commits cannot stash. */
const NO_INITIAL_COMMIT = /You do not have the initial commit yet/u;

/** The question about the files whose unsaved text a stash leaves out. */
const UNSAVED = {
	anyway: sourceControlMessages.stashAnyway,
	detail: sourceControlMessages.stashUnsavedDetail,
	message: sourceControlMessages.stashUnsaved,
	saveAll: sourceControlMessages.stashSaveAll,
} as const;

/** VS Code's commands that stash changes and bring them back. */
export function scmStashCommands(git: ScmGitCommandContext): ScmStashCommands {
	const { intl, quickInput, session } = git;

	/** VS Code's `_stash`: after its questions, stashes with the message given, if any. */
	const createStash = async (
		context: ActionExecutionContext,
		repository: string,
		{ staged = false, untracked = false }: ScmStashOptions,
	): Promise<ActionResult<void>> => {
		const summary = git.summaryOf(repository);
		if (summary === null) return SCM_GIT_UNCHANGED;
		const { counts } = summary;
		if (staged && counts.index === 0) {
			return git.tell(sourceControlMessages.stashNothingStaged, 'info');
		}
		if (counts.index + counts.workingTree + counts.untracked === 0) {
			return git.tell(sourceControlMessages.stashNothing, 'info');
		}
		const unsaved = await git.settleUnsaved(context, repository, UNSAVED);
		if (unsaved.kind === 'stopped') return SCM_GIT_CANCELLED;
		const named = await quickInput.input({
			placeholder: intl.formatMessage(sourceControlMessages.stashMessage),
			prompt: intl.formatMessage(sourceControlMessages.stashMessagePrompt),
			signal: context.signal,
		});
		if (named.kind === 'cancelled') return SCM_GIT_CANCELLED;
		const message = named.value === '' ? undefined : named.value;
		const mutation = { message, op: 'stash-push', repository, staged, untracked } as const;
		const result = await git.run(context, mutation, 'running');
		if (result.kind === 'ok') return SCM_GIT_COMPLETED;
		if (NO_INITIAL_COMMIT.test(result.error.detail ?? '')) {
			return git.tell(sourceControlMessages.stashNoCommit, 'info');
		}
		return git.settle(result.error);
	};

	/** VS Code's `pickStash`: each stash by its number and description, with its age and branch. */
	const pickStash = (
		context: ActionExecutionContext,
		repository: string,
		placeholder: MessageDescriptor,
	) =>
		git.pickLoaded<GitStash>(
			context,
			{ placeholder: intl.formatMessage(placeholder) },
			async (signal) => {
				const read = await readGitStashes(session.git, repository, signal);
				if (read.kind === 'error') return read;
				const now = Date.now();
				const entries = read.value.map((stash): SourceControlPickEntry<GitStash | null> => {
					const age = scmRelativeTime(intl, stash.commitTimeMs, now);
					return {
						description: stash.branch === '' ? age : `${age} • ${stash.branch}`,
						id: stash.commit,
						kind: 'item',
						label: `#${stash.index}: ${stash.description}`,
						value: stash,
					};
				});
				return {
					kind: 'ok',
					value:
						entries.length === 0 ? [git.sayingEntry(sourceControlMessages.stashNone)] : entries,
				};
			},
		);

	/** The latest stash; without one the window says so. */
	const latestStash = async (
		context: ActionExecutionContext,
		repository: string,
	): Promise<
		| { readonly kind: 'ended'; readonly result: ActionResult<void> }
		| { readonly kind: 'found'; readonly stash: GitStash }
	> => {
		const page = await session.git.stashes({ repository }, context.signal);
		if (page.kind === 'error') return { kind: 'ended', result: git.settle(page.error) };
		const [stash] = page.value.stashes;
		return stash === undefined
			? { kind: 'ended', result: git.tell(sourceControlMessages.stashNoneLatest, 'info') }
			: { kind: 'found', stash };
	};

	/** Brings a stash's changes back, without restaging what it had staged, as VS Code does. */
	const bringBack = async (
		context: ActionExecutionContext,
		repository: string,
		op: 'stash-apply' | 'stash-pop',
		{ commit, index }: GitStash,
	): Promise<ActionResult<void>> => {
		const mutation = { commit, index, op, repository, staged: false } as const;
		return git.completed(await git.run(context, mutation, 'running'));
	};

	const bringBackLatest =
		(op: 'stash-apply' | 'stash-pop'): ScmGitCommandRun =>
		async (context, repository) => {
			const latest = await latestStash(context, repository);
			return latest.kind === 'ended'
				? latest.result
				: bringBack(context, repository, op, latest.stash);
		};

	const bringBackPicked =
		(op: 'stash-apply' | 'stash-pop', placeholder: MessageDescriptor): ScmGitCommandRun =>
		async (context, repository) => {
			const picked = await pickStash(context, repository, placeholder);
			return picked.kind === 'ended'
				? picked.result
				: bringBack(context, repository, op, picked.value);
		};

	/** `git.stashDrop`: after VS Code's question. */
	const drop: ScmGitCommandRun = async (context, repository) => {
		const picked = await pickStash(context, repository, sourceControlMessages.stashDropPick);
		if (picked.kind === 'ended') return picked.result;
		const { commit, description, index } = picked.value;
		const question = intl.formatMessage(sourceControlMessages.stashDropQuestion, {
			stash: description,
		});
		const answer = await git.ask(context, question, [sourceControlMessages.stashDropYes]);
		if (answer === null) return SCM_GIT_CANCELLED;
		const mutation = { commit, index, op: 'stash-drop', repository } as const;
		return git.completed(await git.run(context, mutation, 'running'));
	};

	/** `git.stashDropAll`: after VS Code's question, which counts them. */
	const dropAll: ScmGitCommandRun = async (context, repository) => {
		const read = await readGitStashes(session.git, repository, context.signal);
		if (read.kind === 'error') return git.settle(read.error);
		const count = read.value.length;
		if (count === 0) return git.tell(sourceControlMessages.stashNoneLatest, 'info');
		const question = intl.formatMessage(sourceControlMessages.stashDropAllQuestion, { count });
		const answer = await git.ask(context, question, [sourceControlMessages.stashDropYes]);
		if (answer === null) return SCM_GIT_CANCELLED;
		return git.completed(await git.run(context, { op: 'stash-clear', repository }, 'running'));
	};

	/** `git.stashView`: everything the stash holds, in one list. */
	const view: ScmGitCommandRun = async (context, repository) => {
		const picked = await pickStash(context, repository, sourceControlMessages.stashViewPick);
		if (picked.kind === 'ended') return picked.result;
		const { commit, description, index, parents } = picked.value;
		const [parent, , untracked = null] = parents;
		if (parent === undefined) return SCM_GIT_UNCHANGED;
		return git.openChange(context, {
			commit,
			kind: 'stash-diff',
			parent,
			repository,
			reveal: null,
			title: intl.formatMessage(sourceControlMessages.stashViewTitle, { description, index }),
			untracked,
		});
	};

	return {
		stash: (context, repository) => createStash(context, repository, {}),
		'stash-apply': bringBackPicked('stash-apply', sourceControlMessages.stashApplyPick),
		'stash-apply-latest': bringBackLatest('stash-apply'),
		'stash-drop': drop,
		'stash-drop-all': dropAll,
		'stash-include-untracked': (context, repository) =>
			createStash(context, repository, { untracked: true }),
		'stash-pop': bringBackPicked('stash-pop', sourceControlMessages.stashPopPick),
		'stash-pop-latest': bringBackLatest('stash-pop'),
		'stash-staged': (context, repository) => createStash(context, repository, { staged: true }),
		'stash-view': view,
	};
}
