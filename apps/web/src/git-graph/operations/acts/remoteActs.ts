import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import { gitGraphOperationsMessages } from '@orchbee/i18n';

import type { GitMutation, GitPushedRef } from '../../../file-session';
import { scmBranchName } from '../../../source-control';
import type { GraphReference } from '../../model/graphReferences';
import type { ReadHistory } from '../../model/shown-history';
import { CANCELLED, COMPLETED, UNCHANGED } from '../constants/graph-act-results';
import { hasTrackedChanges } from '../describe/graph-dialog-parts';
import { describePull, type PullChoices } from '../describe/join-dialogs';
import {
	describeApart,
	describePublish,
	type ApartAnswer,
	type PublishChoices,
} from '../describe/push-dialogs';
import {
	headPoint,
	revisionOf,
	upstreamOf,
	usualRemote,
	type GraphHead,
	type NamedPoint,
} from '../facts/graph-points';
import { pullFacts } from '../facts/join-facts';
import { pushState } from '../facts/push-state';
import type { GraphGit } from '../GraphGit';
import type { GraphActRun, GraphActRuns } from '../types/graph-act';
import { targetBranch, targetPoint } from '../utils/graph-act-targets';
import { fetchAll } from './fetchAll';

const messages = gitGraphOperationsMessages;

type MergeWith = Extract<GitMutation, { op: 'merge-with' }>;

const HEADS = 'refs/heads/';

/** The acts that reach a repository's remotes; `switchTo` puts the files at another branch. */
export function remoteActs(
	git: GraphGit,
	switchTo: GraphActRun,
): Pick<GraphActRuns, 'fetch' | 'fetch-prune' | 'pull' | 'push' | 'push-up-to' | 'update'> {
	const { repository } = git;

	const pushRef = (
		{ remote }: GraphReference,
		force: 'lease' | 'none',
		ref: GitPushedRef,
	): GitMutation => ({
		force,
		op: 'push-refs',
		refs: [ref],
		remote: remote ?? '',
		repository,
		setUpstream: false,
	});

	/** Says that the remote branch has commits the branch lacks, and offers to get them. */
	const tellBehind = (branch: GraphReference, upstream: GraphReference): ActionResult<void> => {
		const here = git.history?.references.current?.name === branch.name;
		return git.tell(
			messages.failureBehind,
			'warning',
			{ upstream: upstream.short },
			here
				? { act: 'pull', label: messages.pushPull, target: { kind: 'repository' } }
				: { act: 'fetch', label: messages.menuFetch, target: { kind: 'repository' } },
		);
	};

	/** Pushes without overwriting anything. */
	const pushForward = async (
		context: ActionExecutionContext,
		branch: GraphReference,
		upstream: GraphReference,
		source: string,
	): Promise<ActionResult<void>> => {
		const ref = { source, target: `${HEADS}${upstream.local}` };
		const result = await git.run(context, pushRef(upstream, 'none', ref), 'push');
		if (result.kind === 'ok') return COMPLETED;
		return result.error.gitErrorCode === 'push-rejected'
			? tellBehind(branch, upstream)
			: git.settle(result.error);
	};

	/** Overwrites the remote branch, as long as it is where the person saw it. */
	const pushOver = async (
		context: ActionExecutionContext,
		{ commit, reference }: NamedPoint,
		upstream: GraphReference,
	): Promise<ActionResult<void>> => {
		const target = `${HEADS}${upstream.local}`;
		const over = { expected: upstream.commit, source: commit, target };
		const pushed = await git.change(context, pushRef(upstream, 'lease', over), 'push');
		if (pushed !== COMPLETED) return pushed;
		const back = { expected: commit, source: upstream.commit, target };
		git.undo.offer(
			git.say(messages.pushForced, { branch: reference.short, upstream: upstream.short }),
			{ kind: 'runs', mutations: [pushRef(upstream, 'lease', back)] },
		);
		return COMPLETED;
	};

	const publish = async (
		context: ActionExecutionContext,
		branch: GraphReference,
	): Promise<ActionResult<void>> => {
		const remote = git.history === null ? null : usualRemote(git.history);
		if (remote === null) return git.tell(messages.refusedNoRemote, 'warning');
		const answer = await git.ask<PublishChoices>(
			context,
			{ name: branch.short, remote },
			(view, choices, change) => {
				const now = view.history.references.byName.get(branch.name);
				return now === undefined ? null : describePublish(view, now, choices, change);
			},
		);
		if (answer === null) return CANCELLED;
		const target = `${HEADS}${scmBranchName(answer.choices.name)}`;
		return git.change(
			context,
			{
				force: 'none',
				op: 'push-refs',
				refs: [{ source: branch.name, target }],
				remote: answer.choices.remote,
				repository,
				setUpstream: true,
			},
			'push',
		);
	};

	const mergeOf = (
		revision: string,
		{ autostash, fastForward }: Pick<MergeWith, 'autostash' | 'fastForward'>,
	): MergeWith => ({
		autostash,
		commit: true,
		fastForward,
		op: 'merge-with',
		repository,
		revision,
		squash: false,
	});

	/** Brings the branch checked out and its remote one together, the way the person chooses. */
	const pullApart = async (
		context: ActionExecutionContext,
		latest: () => ReadHistory,
	): Promise<ActionResult<void>> => {
		const answer = await git.askOnBranch<PullChoices>(
			context,
			{ way: 'merge' },
			(view, choices, change) => {
				const facts = pullFacts(view.history, view.head);
				return facts === null ? null : describePull(view, facts, choices, change);
			},
			latest,
		);
		const facts = answer === null ? null : pullFacts(answer.view.history, answer.head);
		if (answer === null || facts === null) return CANCELLED;
		const { choices, head, view } = answer;
		const { way } = choices;
		const { onto } = facts;
		const branch = head.reference.short;
		const autostash = hasTrackedChanges(view.summary);
		const revision = revisionOf(view.history, onto);
		return git.changeHead(context, {
			activity: 'pull',
			done: git.say(messages.pullDone, { branch, upstream: onto.reference.short }),
			head,
			mutation:
				way === 'merge'
					? mergeOf(revision, { autostash, fastForward: 'allow' })
					: { autostash, onto: revision, op: 'rebase-onto', repository },
			stops: git.stopping(way, { branch, name: view.words.point(onto) }),
		});
	};

	/** Says that a branch has no remote one to pull from, and offers to choose one. */
	const tellNoUpstream = ({ gone, name, short }: GraphReference): ActionResult<void> =>
		git.tell(
			messages.failureNoUpstream,
			'warning',
			{ branch: short, gone: String(gone) },
			{ act: 'upstream', label: messages.menuUpstream, target: { kind: 'reference', name } },
		);

	/** Whether the remote branch only has earlier versions of the branch's own commits. */
	const isRewritten = async (
		{ signal }: ActionExecutionContext,
		branch: GraphReference,
	): Promise<boolean> => {
		if (git.history?.references.current?.name !== branch.name) return false;
		const read = await git.session.git.checkRebased(repository, signal);
		return read.kind === 'ok' && read.value;
	};

	/**
	 * Asks what to do about a branch and its remote one that both have commits of their own. A pull
	 * goes by `latest`, what it has fetched already.
	 */
	const settleApart = async (
		context: ActionExecutionContext,
		branch: GraphReference,
		rewritten: boolean,
		latest?: () => ReadHistory,
	): Promise<ActionResult<void>> => {
		const target = { kind: 'reference', name: branch.name } as const;
		const answer = await git.ask<object, ApartAnswer>(
			context,
			{},
			(view) => {
				const point = targetBranch(view.history, target);
				const state = point === null ? null : pushState(view.history, point);
				return point === null || state?.kind !== 'followed' || state.behind.length === 0
					? null
					: describeApart(view, point.reference, state, rewritten);
			},
			latest,
		);
		if (answer === null) return CANCELLED;
		const { history } = answer.view;
		const point = targetBranch(history, target);
		const state = point === null ? null : pushState(history, point);
		if (point === null || state?.kind !== 'followed') return CANCELLED;
		switch (answer.button) {
			case 'force':
				return pushOver(context, point, state.upstream);
			case 'pull':
				return latest === undefined ? pull(context, point, true) : pullApart(context, latest);
			default:
				return switchTo(context, target);
		}
	};

	/**
	 * Brings in what the remote branch has. Only what is there after a fetch tells whether the two are
	 * apart; `warned` is a person who was told already that these may be the same commits.
	 */
	const pull = async (
		context: ActionExecutionContext,
		{ reference: branch }: GraphHead,
		warned: boolean,
	): Promise<ActionResult<void>> => {
		const upstream = git.history === null ? null : upstreamOf(git.history, branch);
		if (upstream === null) return tellNoUpstream(branch);
		if (upstream.remote !== null) {
			const remote = { kind: 'named', name: upstream.remote } as const;
			const fetching = {
				background: false,
				op: 'fetch',
				prune: false,
				remote,
				repository,
			} as const;
			const fetched = await git.run(context, fetching, 'pull');
			if (fetched.kind === 'error') return git.settle(fetched.error);
		}
		const read = await git.activity.during('pull', () =>
			git.latestWith(upstream.name, context.signal),
		);
		if (read.kind === 'error') return git.settle(read.error);
		const latest = read.value;
		const head = headPoint(latest());
		if (head?.reference.name !== branch.name) return git.tellStale();
		// A fetch forgets branches that the remote no longer has, where Git is set up so.
		if (upstreamOf(latest(), head.reference) === null) return tellNoUpstream(head.reference);
		const facts = pullFacts(latest(), head);
		if (facts === null) return COMPLETED;
		if (facts.own > 0) {
			return !warned && (await isRewritten(context, branch))
				? settleApart(context, head.reference, true, latest)
				: pullApart(context, latest);
		}
		return git.changeHead(context, {
			activity: 'pull',
			// A branch without commits of its own only gets what others made.
			done: null,
			head,
			mutation: mergeOf(revisionOf(latest(), facts.onto), {
				autostash: false,
				fastForward: 'only',
			}),
			stops: null,
		});
	};

	return {
		fetch: (context) => fetchAll(git, context, false),
		'fetch-prune': (context) => fetchAll(git, context, true),
		pull: async (context) => {
			const head = git.history === null ? null : headPoint(git.history);
			return head === null ? UNCHANGED : pull(context, head, false);
		},
		push: async (context, target) => {
			const { history } = git;
			const point = history === null ? null : targetBranch(history, target);
			if (history === null || point === null) return UNCHANGED;
			const { reference } = point;
			const state = pushState(history, point);
			if (state.kind === 'unpublished') return publish(context, reference);
			const { ahead, behind, upstream } = state;
			if (behind.length === 0) return pushForward(context, reference, upstream, reference.name);
			return ahead.length === 0
				? tellBehind(reference, upstream)
				: settleApart(context, reference, await isRewritten(context, reference));
		},
		'push-up-to': async (context, target) => {
			const { history } = git;
			const head = history === null ? null : headPoint(history);
			const point = history === null ? null : targetPoint(history, target);
			if (history === null || head === null || point === null) return UNCHANGED;
			const upstream = upstreamOf(history, head.reference);
			return upstream === null
				? UNCHANGED
				: pushForward(context, head.reference, upstream, point.commit);
		},
		update: async (context, target) => {
			const { history } = git;
			const point = history === null ? null : targetBranch(history, target);
			if (history === null || point === null) return UNCHANGED;
			const { reference } = point;
			const upstream = upstreamOf(history, reference);
			if (upstream === null) return UNCHANGED;
			const result = await git.run(
				context,
				{
					branch: upstream.local,
					into: reference.short,
					op: 'branch-fetch',
					remote: upstream.remote ?? '',
					repository,
				},
				'fetch',
			);
			if (result.kind === 'ok') return COMPLETED;
			return result.error.gitErrorCode === 'branch-fast-forward-rejected'
				? git.tell(
						messages.failureOwn,
						'warning',
						{ branch: reference.short, upstream: upstream.short },
						{
							act: 'switch',
							label: messages.menuSwitch,
							target: { kind: 'reference', name: reference.name },
							values: { name: reference.short },
						},
					)
				: git.settle(result.error);
		},
	};
}
