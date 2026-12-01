import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import { sourceControlMessages } from '@orchbee/i18n';

import type { FileResult, GitRef, GitRemote, GitRepositorySummary } from '../../file-session';
import { scmUpstreamRemote } from '../model/scm-repository-row';
import type { SourceControlPickEntry } from '../types/source-control-ports';
import { scmOtherRefsSkipped, scmRefEntries } from '../utils/scm-ref-entries';
import { askScmBranchName } from './askScmBranchName';
import {
	SCM_GIT_CANCELLED,
	SCM_GIT_COMPLETED,
	SCM_GIT_UNCHANGED,
	type ScmGitCommandRun,
} from './scm-git-command-run';
import type { ScmGitCommandContext } from './ScmGitCommandContext';

/** Changes one named branch of a repository. */
type ScmNamedBranchRun = (
	context: ActionExecutionContext,
	repository: string,
	name: string,
) => Promise<ActionResult<void>>;

interface ScmBranchCommands {
	/** Deletes a branch; one that is not fully merged, only after VS Code's question. */
	readonly deleteBranch: ScmNamedBranchRun;
	/** Deletes a remote branch at its remote. */
	readonly deleteRemoteBranch: ScmNamedBranchRun;
	readonly runs: Readonly<
		Record<
			| 'delete-branch'
			| 'delete-remote-branch'
			| 'merge'
			| 'rebase'
			| 'rebase-abort'
			| 'rename-branch'
			| 'undo-commit',
			ScmGitCommandRun
		>
	>;
}

/** A remote branch's remote and its name there; null when it names none. */
function remoteBranchOf(
	name: string,
	remotes: readonly GitRemote[],
): { readonly branch: string; readonly remote: string } | null {
	const remote = scmUpstreamRemote(name, remotes)?.name ?? name.slice(0, name.indexOf('/'));
	const branch = name.slice(remote.length + 1);
	return remote === '' || branch === '' ? null : { branch, remote };
}

/** VS Code's commands that change a repository's branches, and the one that undoes a commit. */
export function scmBranchCommands(git: ScmGitCommandContext): ScmBranchCommands {
	const { intl, model, session } = git;

	/** The references of these kinds apart from the current branch and its upstream. */
	const otherRefs = async (
		summary: GitRepositorySummary,
		kinds: readonly GitRef['type'][],
		signal: AbortSignal,
	) => {
		const read = await git.readRefs(summary.repository, signal);
		if (read.kind === 'error') return read;
		const { refs, remotes } = read.value;
		const skipped = scmOtherRefsSkipped(summary);
		const entries = scmRefEntries({ intl, kinds, refs, skipped }, (ref) => ({ ref, remotes }));
		return { kind: 'ok', value: { entries, refs, remotes } } as const;
	};

	const deleteBranch: ScmNamedBranchRun = async (context, repository, branch) => {
		const run = (force: boolean): Promise<FileResult<unknown>> =>
			git.run(context, { force, name: branch, op: 'branch-delete', repository }, 'running');
		const result = await run(false);
		if (result.kind === 'ok') return SCM_GIT_COMPLETED;
		if (result.error.gitErrorCode !== 'branch-not-fully-merged') return git.settle(result.error);
		const question = intl.formatMessage(sourceControlMessages.branchNotMerged, { branch });
		const answer = await git.ask(context, question, [sourceControlMessages.branchDeleteAnyway]);
		return answer === null ? SCM_GIT_UNCHANGED : git.completed(await run(true));
	};

	const deleteAt = async (
		context: ActionExecutionContext,
		repository: string,
		named: ReturnType<typeof remoteBranchOf>,
	): Promise<ActionResult<void>> => {
		if (named === null) return SCM_GIT_UNCHANGED;
		const { branch: name, remote } = named;
		const mutation = { name, op: 'branch-delete-remote', remote, repository } as const;
		return git.completed(await git.run(context, mutation, 'running'));
	};

	/** `git.deleteBranch`. */
	const deletePicked: ScmGitCommandRun = async (context, repository) => {
		const summary = git.summaryOf(repository);
		if (summary === null) return SCM_GIT_UNCHANGED;
		const picked = await git.pickLoaded<{ readonly ref: GitRef }>(
			context,
			{ placeholder: intl.formatMessage(sourceControlMessages.branchDeletePick) },
			async (signal) => {
				const others = await otherRefs(summary, ['head'], signal);
				return others.kind === 'ok' ? { kind: 'ok', value: others.value.entries } : others;
			},
		);
		return picked.kind === 'ended'
			? picked.result
			: deleteBranch(context, repository, picked.value.ref.name);
	};

	/** `git.deleteRemoteBranch`. */
	const deleteRemotePicked: ScmGitCommandRun = async (context, repository) => {
		const summary = git.summaryOf(repository);
		if (summary === null) return SCM_GIT_UNCHANGED;
		const picked = await git.pickLoaded<{
			readonly ref: GitRef;
			readonly remotes: readonly GitRemote[];
		}>(
			context,
			{ placeholder: intl.formatMessage(sourceControlMessages.branchDeleteRemotePick) },
			async (signal) => {
				const others = await otherRefs(summary, ['remote-head'], signal);
				return others.kind === 'ok' ? { kind: 'ok', value: others.value.entries } : others;
			},
		);
		if (picked.kind === 'ended') return picked.result;
		const { ref, remotes } = picked.value;
		return deleteAt(context, repository, remoteBranchOf(ref.name, remotes));
	};

	/** `git.renameBranch`: the current branch. */
	const renameBranch: ScmGitCommandRun = async (context, repository) => {
		const current = git.summaryOf(repository)?.head.branch ?? '';
		const name = await askScmBranchName(git, repository, context.signal, current);
		if (name === null) return SCM_GIT_CANCELLED;
		const mutation = { name, op: 'branch-rename', repository } as const;
		const result = await git.run(context, mutation, 'running');
		if (result.kind === 'ok') return SCM_GIT_COMPLETED;
		switch (result.error.gitErrorCode) {
			case 'branch-already-exists':
				return git.tell(sourceControlMessages.branchNamedExists, 'error', { branch: name });
			case 'invalid-branch-name':
				return git.tell(sourceControlMessages.branchInvalid, 'error');
			default:
				return git.settle(result.error);
		}
	};

	/** `git.merge`: another branch or a tag into the current branch. */
	const merge: ScmGitCommandRun = async (context, repository) => {
		const summary = git.summaryOf(repository);
		if (summary === null) return SCM_GIT_UNCHANGED;
		const picked = await git.pickLoaded<{ readonly ref: GitRef }>(
			context,
			{ placeholder: intl.formatMessage(sourceControlMessages.mergePick) },
			async (signal) => {
				const others = await otherRefs(summary, ['head', 'remote-head', 'tag'], signal);
				return others.kind === 'ok' ? { kind: 'ok', value: others.value.entries } : others;
			},
		);
		if (picked.kind === 'ended') return picked.result;
		const mutation = { op: 'merge', repository, revision: picked.value.ref.name } as const;
		return git.completed(await git.run(context, mutation, 'running'));
	};

	/** `git.rebase`: the current branch onto another, its upstream offered first. */
	const rebase: ScmGitCommandRun = async (context, repository) => {
		const summary = git.summaryOf(repository);
		if (summary === null) return SCM_GIT_UNCHANGED;
		const picked = await git.pickLoaded<string>(
			context,
			{ placeholder: intl.formatMessage(sourceControlMessages.rebasePick) },
			async (signal) => {
				const others = await otherRefs(summary, ['head', 'remote-head'], signal);
				if (others.kind === 'error') return others;
				const { entries, refs } = others.value;
				const upstream = refs.find(
					({ name, type }) => type === 'remote-head' && name === summary.upstream?.name,
				);
				const named = entries.map(
					(entry): SourceControlPickEntry<string> =>
						entry.kind === 'item' ? { ...entry, value: entry.value.ref.name } : entry,
				);
				if (upstream === undefined) return { kind: 'ok', value: named };
				const first: SourceControlPickEntry<string> = {
					description: intl.formatMessage(sourceControlMessages.rebaseUpstream),
					icon: { kind: 'product', name: 'cloud' },
					id: 'upstream',
					kind: 'item',
					label: upstream.name,
					value: upstream.name,
				};
				return { kind: 'ok', value: [first, ...named] };
			},
		);
		if (picked.kind === 'ended') return picked.result;
		const mutation = { op: 'rebase', repository, revision: picked.value } as const;
		return git.completed(await git.run(context, mutation, 'running'));
	};

	const rebaseAbort: ScmGitCommandRun = async (context, repository) => {
		const mutation = { op: 'abort', operation: 'rebase', repository } as const;
		return git.completed(await git.run(context, mutation, 'running'));
	};

	/**
	 * `git.undoCommit`: the branch goes back to the last commit's parent with its changes staged, and
	 * the commit input takes its message. A merge commit is undone only after VS Code's question.
	 */
	const undoCommit = async (
		context: ActionExecutionContext,
		repository: string,
	): Promise<ActionResult<void>> => {
		const { signal } = context;
		const log = await session.git.log(
			{ follow: false, limit: 1, path: repository, repository, statistics: false },
			signal,
		);
		const [last] = log.kind === 'ok' ? log.value.commits : [];
		if (log.kind === 'error' && git.summaryOf(repository)?.head.commit !== null) {
			return git.settle(log.error);
		}
		if (last === undefined) return git.tell(sourceControlMessages.undoCommitNoHead, 'warning');
		if (last.parents.length > 1) {
			const question = intl.formatMessage(sourceControlMessages.undoMergeCommit);
			const answer = await git.ask(context, question, [sourceControlMessages.undoMergeCommitYes]);
			if (answer === null) return SCM_GIT_CANCELLED;
		}
		const mutation = { commit: last.commit, op: 'undo-commit', repository } as const;
		const result = await git.run(context, mutation, 'running');
		if (result.kind === 'error') return git.settle(result.error);
		model.input(repository).set(last.message);
		return SCM_GIT_COMPLETED;
	};

	return {
		deleteBranch,
		// The graph names a remote branch alone, which VS Code splits at its first slash.
		deleteRemoteBranch: (context, repository, name) =>
			deleteAt(context, repository, remoteBranchOf(name, [])),
		runs: {
			'delete-branch': deletePicked,
			'delete-remote-branch': deleteRemotePicked,
			merge,
			rebase,
			'rebase-abort': rebaseAbort,
			'rename-branch': renameBranch,
			'undo-commit': undoCommit,
		},
	};
}
