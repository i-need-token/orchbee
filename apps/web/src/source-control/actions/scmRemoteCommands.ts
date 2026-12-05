import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import { sourceControlMessages } from '@orchbee/i18n';

import type { GitMutation, GitRemote } from '../../file-session';
import {
	scmHeadShortName,
	scmRemoteReadOnly,
	scmUpstreamRemote,
} from '../model/scm-repository-row';
import type { SourceControlPickEntry } from '../types/source-control-ports';
import { SCM_NO_REFS_SKIPPED, scmRefEntries } from '../utils/scm-ref-entries';
import {
	SCM_GIT_CANCELLED,
	SCM_GIT_COMPLETED,
	SCM_GIT_UNCHANGED,
	type ScmGitCommandRun,
} from './scm-git-command-run';
import type { ScmGitCommandContext } from './ScmGitCommandContext';
import type { scmRemoteListCommands } from './scmRemoteListCommands';

/** Which remotes a fetch reaches. */
type ScmFetchRemote = Extract<GitMutation, { readonly op: 'fetch' }>['remote'];

type ScmPull = Extract<GitMutation, { readonly op: 'pull' }>;
type ScmPush = Extract<GitMutation, { readonly op: 'push' }>;

type ScmRemoteCommands = Readonly<
	Record<
		| 'fetch'
		| 'fetch-all'
		| 'fetch-prune'
		| 'publish'
		| 'pull'
		| 'pull-from'
		| 'pull-rebase'
		| 'push'
		| 'push-tags'
		| 'push-to'
		| 'sync',
		ScmGitCommandRun
	>
>;

/** A remote to push to, or what the command reports without one. */
type ScmPushRemote =
	| { readonly kind: 'ended'; readonly result: ActionResult<void> }
	| { readonly kind: 'remote'; readonly name: string };

/** The answers to the warning about a rebased branch, in the order its card shows them. */
const REBASED_ANSWERS = [
	sourceControlMessages.remoteRebasedAlways,
	sourceControlMessages.remoteRebasedPull,
	sourceControlMessages.remoteRebasedDont,
] as const;
const ALWAYS_PULL = 0;
const DONT_PULL = 2;

/** The answers to the questions before a sync and a publish, the primary one first. */
const SYNC_ANSWERS = [
	sourceControlMessages.remoteOk,
	sourceControlMessages.remoteOkDontShowAgain,
] as const;
const PUBLISH_ANSWERS = [
	sourceControlMessages.remoteOk,
	sourceControlMessages.remoteOkDontAskAgain,
] as const;
/** OK, Don’t Show Again or OK, Don’t Ask Again, which also stops the question. */
const OK_STOP_ASKING = 1;

/** VS Code's commands that reach a repository's remotes. */
export function scmRemoteCommands(
	git: ScmGitCommandContext,
	addRemote: ReturnType<typeof scmRemoteListCommands>['addRemote'],
): ScmRemoteCommands {
	const { branchPublishQuestion, intl, model, quickInput, rebasedBranchQuestion, session } = git;

	const pushOf = (
		repository: string,
		change: Partial<Pick<ScmPush, 'branch' | 'remote' | 'setUpstream' | 'tags'>>,
	): ScmPush => ({
		branch: null,
		force: 'none',
		op: 'push',
		remote: null,
		repository,
		setUpstream: false,
		tags: false,
		...change,
	});

	/** VS Code's warning that there is no remote to push to, whose button adds one. */
	const tellNoPushRemote = (repository: string): ActionResult<void> =>
		git.offer(repository, sourceControlMessages.remotePushNoRemotes, {
			button: sourceControlMessages.remoteAddButton,
			command: { kind: 'add-remote' },
			severity: 'warning',
		});

	/** VS Code's pick of where a branch goes, which can add a remote for it. */
	const pickPushRemote = async (
		context: ActionExecutionContext,
		repository: string,
		branch: string,
		remotes: readonly GitRemote[],
	): Promise<ScmPushRemote> => {
		const entries = remotes.map(
			({ name, pushUrl }): SourceControlPickEntry<string | null> => ({
				description: pushUrl ?? undefined,
				id: name,
				kind: 'item',
				label: name,
				value: name,
			}),
		);
		entries.push({
			icon: { kind: 'product', name: 'add' },
			id: '',
			kind: 'item',
			label: intl.formatMessage(sourceControlMessages.remoteAddNew),
			value: null,
		});
		const outcome = await quickInput.pick({
			entries,
			placeholder: intl.formatMessage(sourceControlMessages.remotePublishPick, { branch }),
			signal: context.signal,
		});
		if (outcome.kind === 'cancelled') return { kind: 'ended', result: SCM_GIT_CANCELLED };
		if (outcome.value !== null) return { kind: 'remote', name: outcome.value };
		const added = await addRemote(context, repository);
		return added.kind === 'ended' ? added : { kind: 'remote', name: added.name };
	};

	/**
	 * `git.publish`: the branch to its only remote, or to the one picked, tracking it from then on.
	 * After a push that found no upstream, dismissing the pick leaves things as the push left them.
	 */
	const publish = async (
		context: ActionExecutionContext,
		repository: string,
		afterPush = false,
	): Promise<ActionResult<void>> => {
		const branch = git.summaryOf(repository)?.head.branch ?? null;
		if (branch === null) return git.tell(sourceControlMessages.remotePushDetached, 'warning');
		const remotes = await git.readRemotes(repository, context.signal);
		if (remotes.kind === 'error') return git.settle(remotes.error);
		const [only, ...others] = remotes.value;
		if (only === undefined)
			return git.tell(sourceControlMessages.remotePublishNoRemotes, 'warning');
		let remote = only.name;
		if (others.length > 0) {
			const picked = await pickPushRemote(context, repository, branch, remotes.value);
			if (picked.kind === 'ended') {
				return afterPush && picked.result.kind === 'cancelled' ? SCM_GIT_UNCHANGED : picked.result;
			}
			remote = picked.name;
		}
		const mutation = pushOf(repository, { branch, remote, setUpstream: true });
		return git.completed(await git.run(context, mutation, 'syncing'));
	};

	/**
	 * `git.push`: the branch to its upstream. A branch without one offers to publish instead, after
	 * VS Code's question unless it was once answered OK, Don’t Ask Again.
	 */
	const push: ScmGitCommandRun = async (context, repository) => {
		const remotes = await git.readRemotes(repository, context.signal);
		if (remotes.kind === 'error') return git.settle(remotes.error);
		if (remotes.value.length === 0) return tellNoPushRemote(repository);
		const branch = git.summaryOf(repository)?.head.branch ?? null;
		if (branch === null) return git.tell(sourceControlMessages.remotePushDetached, 'warning');
		const result = await git.run(context, pushOf(repository, {}), 'syncing');
		if (result.kind === 'ok') return SCM_GIT_COMPLETED;
		if (result.error.gitErrorCode !== 'no-upstream-branch') return git.settle(result.error);
		if (branchPublishQuestion.asks()) {
			const answer = await git.ask(
				context,
				intl.formatMessage(sourceControlMessages.remotePublishQuestion, { branch }),
				PUBLISH_ANSWERS,
			);
			// The push already ran and changed nothing, so declining leaves the repository as it was.
			if (answer === null) return SCM_GIT_UNCHANGED;
			if (answer === OK_STOP_ASKING) branchPublishQuestion.stopAsking();
		}
		return publish(context, repository, true);
	};

	/** `git.pushTo`: the branch to the remote picked, which it does not track because of it. */
	const pushTo: ScmGitCommandRun = async (context, repository) => {
		const remotes = await git.readRemotes(repository, context.signal);
		if (remotes.kind === 'error') return git.settle(remotes.error);
		if (remotes.value.length === 0) return tellNoPushRemote(repository);
		const branch = git.summaryOf(repository)?.head.branch ?? null;
		if (branch === null) return git.tell(sourceControlMessages.remotePushDetached, 'warning');
		const pushable = remotes.value.filter(({ pushUrl }) => pushUrl !== null);
		const picked = await pickPushRemote(context, repository, branch, pushable);
		if (picked.kind === 'ended') return picked.result;
		const mutation = pushOf(repository, { branch, remote: picked.name });
		return git.completed(await git.run(context, mutation, 'syncing'));
	};

	/** `git.pushTags`: every tag, to where Git pushes without being told. */
	const pushTags: ScmGitCommandRun = async (context, repository) => {
		const remotes = await git.readRemotes(repository, context.signal);
		if (remotes.kind === 'error') return git.settle(remotes.error);
		if (remotes.value.length === 0) return tellNoPushRemote(repository);
		return git.completed(await git.run(context, pushOf(repository, { tags: true }), 'syncing'));
	};

	/**
	 * VS Code's warning before a pull into a branch that looks rebased, unless it was once answered
	 * Always Pull: what the person would do, or null once the command is cancelled meanwhile. A
	 * branch Git cannot compare with its upstream is pulled into.
	 */
	const settleRebased = async (
		context: ActionExecutionContext,
		repository: string,
	): Promise<'dont-pull' | 'pull' | null> => {
		const branch = git.summaryOf(repository)?.head.branch ?? null;
		if (branch === null || !rebasedBranchQuestion.asks()) return 'pull';
		const { signal } = context;
		const rebased = await session.git.checkRebased(repository, signal);
		if (signal.aborted) return null;
		if (rebased.kind === 'error' || !rebased.value) return 'pull';
		const answer = await git.warn(
			context,
			intl.formatMessage(sourceControlMessages.remoteRebased, { branch }),
			REBASED_ANSWERS,
		);
		if (signal.aborted) return null;
		if (answer === null || answer === DONT_PULL) return 'dont-pull';
		if (answer === ALWAYS_PULL) rebasedBranchQuestion.stopAsking();
		return 'pull';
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
			const answer = await git.ask(
				context,
				intl.formatMessage(sourceControlMessages.remoteConfirmSync, {
					branch: separator < 0 ? upstream.name : upstream.name.slice(separator + 1),
					remote: separator < 0 ? '' : upstream.name.slice(0, separator),
				}),
				SYNC_ANSWERS,
			);
			if (answer === null) return SCM_GIT_CANCELLED;
			if (answer === OK_STOP_ASKING) model.writeSetting('git.confirm_sync', false);
		}
		return git.during(repository, 'syncing', async () => {
			const settled = await settleRebased(context, repository);
			if (settled === null) return SCM_GIT_CANCELLED;
			if (settled === 'pull') {
				const mutation = { op: 'sync', rebase: false, repository } as const;
				return git.completed(await git.run(context, mutation));
			}
			// Without its pull, VS Code's sync still pushes what is ahead.
			const ahead = git.summaryOf(repository)?.upstream?.ahead ?? 0;
			if (readOnly || ahead === 0) return SCM_GIT_CANCELLED;
			return git.completed(await git.run(context, pushOf(repository, {})));
		});
	};

	/** Pulls, unless VS Code's warning that the branch looks rebased is answered otherwise. */
	const pullUnlessRebased = (
		context: ActionExecutionContext,
		mutation: ScmPull,
	): Promise<ActionResult<void>> =>
		git.during(mutation.repository, 'syncing', async () =>
			(await settleRebased(context, mutation.repository)) === 'pull'
				? git.completed(await git.run(context, mutation))
				: SCM_GIT_CANCELLED,
		);

	/** `git.pull` and `git.pullRebase`: from the branch's upstream, or as Git decides without one. */
	const pull =
		(rebase: boolean): ScmGitCommandRun =>
		async (context, repository) => {
			const remotes = await git.readRemotes(repository, context.signal);
			if (remotes.kind === 'error') return git.settle(remotes.error);
			if (remotes.value.length === 0) {
				return git.tell(sourceControlMessages.remotePullNoRemotes, 'warning');
			}
			return pullUnlessRebased(context, { op: 'pull', rebase, repository });
		};

	/** `git.pullFrom`: a branch of the only remote, or of the one picked. */
	const pullFrom: ScmGitCommandRun = async (context, repository) => {
		const remotes = await git.readRemotes(repository, context.signal);
		if (remotes.kind === 'error') return git.settle(remotes.error);
		const [only, ...others] = remotes.value;
		if (only === undefined) return git.tell(sourceControlMessages.remotePullNoRemotes, 'warning');
		let remote = only.name;
		if (others.length > 0) {
			const entries = remotes.value.flatMap(
				({ fetchUrl, name }): readonly SourceControlPickEntry<string>[] =>
					fetchUrl === null
						? []
						: [{ description: fetchUrl, id: name, kind: 'item', label: name, value: name }],
			);
			const outcome = await quickInput.pick({
				entries,
				placeholder: intl.formatMessage(sourceControlMessages.remotePullFromRemote),
				signal: context.signal,
			});
			if (outcome.kind === 'cancelled') return SCM_GIT_CANCELLED;
			remote = outcome.value;
		}
		const prefix = `${remote}/`;
		const picked = await git.pickLoaded<string>(
			context,
			{ placeholder: intl.formatMessage(sourceControlMessages.remotePullFromBranch) },
			async (signal) => {
				const read = await git.readRefs(repository, signal);
				if (read.kind === 'error') return read;
				const refs = read.value.refs.filter(({ name }) => name.startsWith(prefix));
				return {
					kind: 'ok',
					value: scmRefEntries<string | null>(
						{ intl, kinds: ['remote-head'], refs, skipped: SCM_NO_REFS_SKIPPED },
						({ name }) => name.slice(prefix.length),
					),
				};
			},
		);
		if (picked.kind === 'ended') return picked.result;
		const from = { branch: picked.value, remote };
		return pullUnlessRebased(context, { from, op: 'pull', rebase: false, repository });
	};

	/** Fetches from the remotes that `choose` picks; null when its question is dismissed. */
	const fetching =
		(
			prune: boolean,
			choose: (
				context: ActionExecutionContext,
				repository: string,
				remotes: readonly GitRemote[],
			) => Promise<ScmFetchRemote | null>,
		): ScmGitCommandRun =>
		async (context, repository) => {
			const remotes = await git.readRemotes(repository, context.signal);
			if (remotes.kind === 'error') return git.settle(remotes.error);
			if (remotes.value.length === 0) {
				return git.tell(sourceControlMessages.remoteFetchNoRemotes, 'warning');
			}
			const remote = await choose(context, repository, remotes.value);
			if (remote === null) return SCM_GIT_CANCELLED;
			const mutation = { background: false, op: 'fetch', prune, remote, repository } as const;
			return git.completed(await git.run(context, mutation));
		};

	/** `git.fetch`: the only remote, else the one picked, the upstream's first, or all of them. */
	const fetch = fetching(false, async ({ signal }, repository, remotes) => {
		if (remotes.length === 1) return { kind: 'default' };
		const fetchable = remotes.filter(({ fetchUrl }) => fetchUrl !== null);
		const upstream = git.summaryOf(repository)?.upstream?.name ?? null;
		const first = upstream === null ? null : scmUpstreamRemote(upstream, fetchable);
		const ordered =
			first === null ? fetchable : [first, ...fetchable.filter((each) => each !== first)];
		const entries: SourceControlPickEntry<ScmFetchRemote>[] = ordered.map(({ fetchUrl, name }) => ({
			description: fetchUrl ?? undefined,
			id: name,
			kind: 'item',
			label: name,
			value: { kind: 'named', name },
		}));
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
			signal,
		});
		return outcome.kind === 'cancelled' ? null : outcome.value;
	});

	return {
		fetch,
		'fetch-all': fetching(false, async () => ({ kind: 'all' })),
		'fetch-prune': fetching(true, async () => ({ kind: 'default' })),
		publish: (context, repository) => publish(context, repository),
		pull: pull(false),
		'pull-from': pullFrom,
		'pull-rebase': pull(true),
		push,
		'push-tags': pushTags,
		'push-to': pushTo,
		sync,
	};
}
