import { sourceControlMessages } from '@orchbee/i18n';

import type { GitMutation } from '../../file-session';
import {
	scmHeadShortName,
	scmRemoteReadOnly,
	scmUpstreamRemote,
} from '../model/scm-repository-row';
import type { SourceControlPickEntry } from '../types/source-control-ports';
import {
	SCM_GIT_CANCELLED,
	SCM_GIT_COMPLETED,
	SCM_GIT_UNCHANGED,
	type ScmGitCommandRun,
} from './scm-git-command-run';
import type { ScmGitCommandContext } from './ScmGitCommandContext';

/** Which remotes a fetch reaches. */
type ScmFetchRemote = Extract<GitMutation, { readonly op: 'fetch' }>['remote'];

type ScmRemoteCommands = Readonly<
	Record<'fetch' | 'publish' | 'pull' | 'push' | 'sync', ScmGitCommandRun>
>;

/** VS Code's commands that reach a repository's remotes. */
export function scmRemoteCommands(git: ScmGitCommandContext): ScmRemoteCommands {
	const { intl, memory, model, quickInput } = git;

	/**
	 * `git.publish`: the branch to its only remote, or to the one picked, tracking it from then on.
	 * After a push that found no upstream, dismissing the pick leaves things as the push left them.
	 */
	const publish = async (
		context: Parameters<ScmGitCommandRun>[0],
		repository: string,
		afterPush = false,
	): ReturnType<ScmGitCommandRun> => {
		const branch = git.summaryOf(repository)?.head.branch ?? null;
		if (branch === null) return git.tell(sourceControlMessages.remotePushDetached, 'warning');
		const remotes = await git.readRemotes(repository, context.signal);
		if (remotes.kind === 'error') return git.settle(remotes.error);
		const [only, ...others] = remotes.value;
		if (only === undefined)
			return git.tell(sourceControlMessages.remotePublishNoRemotes, 'warning');
		let remote = only.name;
		if (others.length > 0) {
			const outcome = await quickInput.pick({
				entries: remotes.value.map(
					({ name, pushUrl }): SourceControlPickEntry<string> => ({
						description: pushUrl ?? undefined,
						id: name,
						kind: 'item',
						label: name,
						value: name,
					}),
				),
				placeholder: intl.formatMessage(sourceControlMessages.remotePublishPick, { branch }),
				signal: context.signal,
			});
			if (outcome.kind === 'cancelled') return afterPush ? SCM_GIT_UNCHANGED : SCM_GIT_CANCELLED;
			remote = outcome.value;
		}
		const mutation = {
			branch,
			force: 'none',
			op: 'push',
			remote,
			repository,
			setUpstream: true,
			tags: false,
		} as const;
		return git.completed(await git.run(context, mutation, 'syncing'));
	};

	/**
	 * `git.push`: the branch to its upstream. A branch without one offers to publish instead, after
	 * VS Code's question unless it was answered OK, Don’t Ask Again in this run.
	 */
	const push: ScmGitCommandRun = async (context, repository) => {
		const remotes = await git.readRemotes(repository, context.signal);
		if (remotes.kind === 'error') return git.settle(remotes.error);
		if (remotes.value.length === 0) {
			return git.tell(sourceControlMessages.remotePushNoRemotes, 'warning');
		}
		const branch = git.summaryOf(repository)?.head.branch ?? null;
		if (branch === null) return git.tell(sourceControlMessages.remotePushDetached, 'warning');
		const mutation = {
			branch: null,
			force: 'none',
			op: 'push',
			remote: null,
			repository,
			setUpstream: false,
			tags: false,
		} as const;
		const result = await git.run(context, mutation, 'syncing');
		if (result.kind === 'ok') return SCM_GIT_COMPLETED;
		if (result.error.gitErrorCode !== 'no-upstream-branch') return git.settle(result.error);
		if (memory.confirmBranchPublish) {
			const answer = await git.confirm(
				intl.formatMessage(sourceControlMessages.remotePublishQuestion, { branch }),
				sourceControlMessages.remoteOkDontAskAgain,
				context.signal,
			);
			// The push already ran and changed nothing, so declining leaves the repository as it was.
			if (answer === null) return SCM_GIT_UNCHANGED;
			if (answer === 'again') memory.confirmBranchPublish = false;
		}
		return publish(context, repository, true);
	};

	/**
	 * `git.sync`: pulls from the upstream and pushes what the pull leaves ahead, after VS Code's
	 * question unless the remote takes no pushes or `git.confirm_sync` is off. A branch without
	 * upstream pushes instead, which offers to publish it.
	 */
	const sync: ScmGitCommandRun = async (context, repository) => {
		const summary = git.summaryOf(repository);
		if (summary === null || scmHeadShortName(summary) === null) return SCM_GIT_UNCHANGED;
		const { upstream } = summary;
		if (upstream === null) return push(context, repository);
		const remote = scmUpstreamRemote(upstream.name, model.state.remotes.get(repository) ?? []);
		const readOnly = remote !== null && scmRemoteReadOnly(remote);
		if (!readOnly && model.state.settings.confirmSync) {
			const separator = remote === null ? upstream.name.indexOf('/') : remote.name.length;
			const answer = await git.confirm(
				intl.formatMessage(sourceControlMessages.remoteConfirmSync, {
					branch: separator < 0 ? upstream.name : upstream.name.slice(separator + 1),
					remote: separator < 0 ? '' : upstream.name.slice(0, separator),
				}),
				sourceControlMessages.remoteOkDontShowAgain,
				context.signal,
			);
			if (answer === null) return SCM_GIT_CANCELLED;
			if (answer === 'again') model.writeSetting('git.confirm_sync', false);
		}
		const mutation = { op: 'sync', rebase: false, repository } as const;
		return git.completed(await git.run(context, mutation, 'syncing'));
	};

	/** `git.pull`: from the branch's upstream, or as Git decides without one. */
	const pull: ScmGitCommandRun = async (context, repository) => {
		const remotes = await git.readRemotes(repository, context.signal);
		if (remotes.kind === 'error') return git.settle(remotes.error);
		if (remotes.value.length === 0) {
			return git.tell(sourceControlMessages.remotePullNoRemotes, 'warning');
		}
		const mutation = { op: 'pull', rebase: false, repository } as const;
		return git.completed(await git.run(context, mutation, 'syncing'));
	};

	/** `git.fetch`: the only remote, else the one picked, the upstream's first, or all of them. */
	const fetch: ScmGitCommandRun = async (context, repository) => {
		const remotes = await git.readRemotes(repository, context.signal);
		if (remotes.kind === 'error') return git.settle(remotes.error);
		if (remotes.value.length === 0) {
			return git.tell(sourceControlMessages.remoteFetchNoRemotes, 'warning');
		}
		let remote: ScmFetchRemote = { kind: 'default' };
		if (remotes.value.length > 1) {
			const fetchable = remotes.value.filter(({ fetchUrl }) => fetchUrl !== null);
			const upstream = git.summaryOf(repository)?.upstream?.name ?? null;
			const first = upstream === null ? null : scmUpstreamRemote(upstream, fetchable);
			const ordered =
				first === null ? fetchable : [first, ...fetchable.filter((each) => each !== first)];
			const entries: SourceControlPickEntry<ScmFetchRemote>[] = ordered.map(
				({ fetchUrl, name }) => ({
					description: fetchUrl ?? undefined,
					id: name,
					kind: 'item',
					label: name,
					value: { kind: 'named', name },
				}),
			);
			entries.push(
				{ kind: 'separator' },
				{
					id: '',
					kind: 'item',
					label: intl.formatMessage(sourceControlMessages.remoteFetchAll),
					value: { kind: 'all' },
				},
			);
			const outcome = await quickInput.pick({
				entries,
				placeholder: intl.formatMessage(sourceControlMessages.remoteFetchPick),
				signal: context.signal,
			});
			if (outcome.kind === 'cancelled') return SCM_GIT_CANCELLED;
			remote = outcome.value;
		}
		const mutation = { background: false, op: 'fetch', prune: false, remote, repository } as const;
		return git.completed(await git.run(context, mutation));
	};

	return {
		fetch,
		publish: (context, repository) => publish(context, repository),
		pull,
		push,
		sync,
	};
}
