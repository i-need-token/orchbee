import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import { gitGraphOperationsMessages, sourceControlMessages } from '@orchbee/i18n';

import type { FileError, GitMutation } from '../../../file-session';
import type { GraphReference } from '../../model/graphReferences';
import { CANCELLED, COMPLETED, UNCHANGED } from '../constants/graph-act-results';
import {
	describeBlockedSwitch,
	describeLook,
	describeNewBranch,
	describeStashBranch,
	typedRevision,
	type BlockedSwitchChoices,
	type LookChoices,
	type NewBranchChoices,
} from '../describe/branch-dialogs';
import { gitCommand } from '../describe/git-command-line';
import { checkedName } from '../describe/graph-dialog-parts';
import { headPoint, revisionOf, upstreamOf, type GraphPoint } from '../facts/graph-points';
import { localTwin } from '../facts/localTwin';
import type { GraphGit } from '../GraphGit';
import type { GraphActRuns, GraphActTarget } from '../types/graph-act';
import { targetPoint, targetReference, targetStash } from '../utils/graph-act-targets';
import { filesInTheWay, isInTheWay } from '../utils/graph-git-failures';
import { changeWithout } from './changeWithout';

const messages = gitGraphOperationsMessages;

/** What Git says when another working tree has the branch checked out. */
const BRANCH_USED =
	/'(?<branch>.*?)' is already (?:checked out|used by worktree) at '(?<path>.*?)'/u;

/** A switch as Git makes it, and as the person is told of it. */
interface Switch {
	/** The command a person would type. */
	readonly command: string;
	readonly mutation: GitMutation;
	/** What is switched to, as it goes into a sentence. */
	readonly name: string;
}

/** Whether the switch was made; what else there was to tell is told. */
type RunSwitch = (context: ActionExecutionContext, wanted: Switch) => Promise<boolean>;

/** Makes a switch; changes in its way are taken along or left in a stash, as the person says. */
function switching(git: GraphGit): RunSwitch {
	/** Another working tree has the branch, which is opened instead. */
	const inUse = ({ detail = '' }: FileError): boolean => {
		const { branch, path } = BRANCH_USED.exec(detail)?.groups ?? {};
		if (branch === undefined || path === undefined) return false;
		const place = git.host.places().get(path);
		const target = { kind: 'worktree', path } as const;
		git.tell(
			sourceControlMessages.worktreeBranchUsed,
			'warning',
			{ branch, path },
			place === undefined
				? { act: 'show-place', label: sourceControlMessages.openWorktree, target }
				: {
						act: 'show-place',
						label: messages.menuShowWorkspace,
						target,
						values: { workspace: place.name },
					},
		);
		return true;
	};

	return async (context, { command, mutation, name }) => {
		const result = await git.run(context, mutation, 'switch');
		if (result.kind === 'ok') return true;
		if (!isInTheWay(result.error)) {
			if (!inUse(result.error)) git.settle(result.error);
			return false;
		}
		const files = filesInTheWay(result.error);
		const answer = await git.ask<BlockedSwitchChoices>(
			context,
			{ along: true },
			(view, choices, change) =>
				describeBlockedSwitch(view, { checkout: command, files, name }, choices, change),
		);
		if (answer === null) return false;
		const stay = !answer.choices.along;
		return changeWithout(git, context, { activity: 'switch', mutation, stay });
	};
}

/** The acts that put the files at another branch or commit, and those that make a branch. */
export function switchActs(
	git: GraphGit,
): Pick<GraphActRuns, 'create-branch' | 'forward' | 'show-place' | 'switch'> {
	const { host, repository } = git;
	const runSwitch = switching(git);

	const checkout = (revision: string, how: 'branch' | 'detached' | 'track'): GitMutation => ({
		detached: how === 'detached',
		op: 'checkout',
		repository,
		revision,
		track: how === 'track',
	});

	const settled = (done: boolean): ActionResult<void> => (done ? COMPLETED : UNCHANGED);

	const switchToBranch = async (
		context: ActionExecutionContext,
		{ name: fullName, short }: GraphReference,
	): Promise<boolean> => {
		const { history } = git;
		if (history === null || fullName === history.graph.head.branch) return false;
		return runSwitch(context, {
			command: gitCommand('checkout', short),
			mutation: checkout(short, 'branch'),
			name: git.words.name(short),
		});
	};

	/** Asks for a new branch at a commit and makes it, with `after` once it is there. */
	const newBranch = async (
		context: ActionExecutionContext,
		target: GraphActTarget,
		{
			name: first = '',
			summary = null,
		}: { readonly name?: string | undefined; readonly summary?: string | null | undefined } = {},
	): Promise<{ readonly name: string } | null> => {
		const answer = await git.ask<NewBranchChoices, 'open'>(
			context,
			{ checkout: true, name: first },
			(view, choices, change) => {
				const from = targetPoint(view.history, target);
				return from === null ? null : describeNewBranch(view, from, choices, change, summary);
			},
		);
		const from = answer === null ? null : targetPoint(answer.view.history, target);
		if (answer === null || from === null) return null;
		const { choices, view } = answer;
		const { existing, name } = checkedName(view, 'branch', choices.name);
		if (answer.button === 'open') {
			if (existing !== null) await switchToBranch(context, existing);
			return null;
		}
		const start = revisionOf(view.history, from);
		const mutation: GitMutation = {
			checkout: choices.checkout,
			name,
			op: 'branch-create',
			repository,
			start,
		};
		if (!choices.checkout) {
			const result = await git.change(context, mutation);
			return result.kind === 'completed' ? { name } : null;
		}
		const made = await runSwitch(context, {
			command: gitCommand('checkout', '-b', name, typedRevision(view.history, from)),
			mutation,
			name: view.words.name(name),
		});
		return made ? { name } : null;
	};

	/** A remote branch is switched to by the local one that follows it, which is made if need be. */
	const switchToRemote = async (
		context: ActionExecutionContext,
		remote: GraphReference,
	): Promise<ActionResult<void>> => {
		const { history } = git;
		if (history === null) return UNCHANGED;
		const twin = localTwin(history, remote);
		if (twin.kind === 'none') {
			return settled(
				await runSwitch(context, {
					command: gitCommand('checkout', '--track', remote.short),
					mutation: checkout(remote.short, 'track'),
					name: git.words.name(remote.short),
				}),
			);
		}
		if (twin.kind === 'taken') {
			const made = await newBranch(
				context,
				{ kind: 'reference', name: remote.name },
				{
					name: `${remote.remote ?? ''}-${remote.local}`,
					summary: git.say(messages.switchOther, { name: twin.name }),
				},
			);
			if (made === null) return UNCHANGED;
			return git.change(context, {
				name: made.name,
				op: 'branch-upstream',
				repository,
				upstream: remote.name,
			});
		}
		const { branch } = twin;
		const here = branch === history.references.current;
		if (!here && !(await switchToBranch(context, branch))) return UNCHANGED;
		const { ahead = 0, behind = 0 } = history.distances.between(branch.commit, remote.commit) ?? {};
		if (ahead > 0 || behind === 0) return COMPLETED;
		git.tell(
			messages.switchBehind,
			'info',
			{ branch: branch.short, count: behind, upstream: remote.short },
			{
				act: 'forward',
				label: messages.switchUpdate,
				target: { kind: 'reference', name: remote.name },
			},
		);
		return COMPLETED;
	};

	/** Shows a commit's files, or starts a branch there to work on. */
	const look = async (
		context: ActionExecutionContext,
		target: GraphActTarget,
	): Promise<ActionResult<void>> => {
		const answer = await git.ask<LookChoices>(
			context,
			{ branch: false, name: '' },
			(view, choices, change) => {
				const point = targetPoint(view.history, target);
				return point === null ? null : describeLook(view, point, choices, change);
			},
		);
		const point: GraphPoint | null =
			answer === null ? null : targetPoint(answer.view.history, target);
		if (answer === null || point === null) return CANCELLED;
		const { choices, view } = answer;
		const revision = revisionOf(view.history, point);
		const typed = typedRevision(view.history, point);
		const { name } = checkedName(view, 'branch', choices.name);
		return settled(
			await runSwitch(
				context,
				choices.branch
					? {
							command: gitCommand('checkout', '-b', name, typed),
							mutation: {
								checkout: true,
								name,
								op: 'branch-create',
								repository,
								start: revision,
							},
							name: view.words.name(name),
						}
					: {
							command: gitCommand('checkout', '--detach', typed),
							mutation: checkout(revision, 'detached'),
							name: view.words.point(point),
						},
			),
		);
	};

	/** A branch at the commit a stash was made on. */
	const stashBranch = async (
		context: ActionExecutionContext,
		target: GraphActTarget,
	): Promise<ActionResult<void>> => {
		const answer = await git.ask(context, { name: '' }, (view, choices, change) => {
			const stash = targetStash(view.history, target);
			return stash === null ? null : describeStashBranch(view, stash, choices, change);
		});
		const stash = answer === null ? null : targetStash(answer.view.history, target);
		if (answer === null || stash === null) return CANCELLED;
		const { commit, index } = stash;
		const { name } = checkedName(answer.view, 'branch', answer.choices.name);
		return git.change(context, { commit, index, name, op: 'stash-branch', repository }, 'switch');
	};

	return {
		'create-branch': async (context, target) =>
			target.kind === 'stash'
				? stashBranch(context, target)
				: settled((await newBranch(context, target)) !== null),
		forward: async (context, target) => {
			const { history } = git;
			const head = history === null ? null : headPoint(history);
			const point = history === null ? null : targetPoint(history, target);
			if (history === null || head === null || point === null) return UNCHANGED;
			const { reference: branch } = head;
			const follows = point.reference !== null && upstreamOf(history, branch) === point.reference;
			return git.changeHead(context, {
				activity: 'merge',
				// What a branch gets from the remote one it follows is what others made.
				done: follows
					? null
					: git.say(messages.moveDone, { branch: branch.short, name: git.words.point(point) }),
				head,
				mutation: {
					autostash: false,
					commit: true,
					fastForward: 'only',
					op: 'merge-with',
					repository,
					revision: revisionOf(history, point),
					squash: false,
				},
				stops: null,
			});
		},
		'show-place': async (_context, target) => {
			const { history } = git;
			const branch = history === null ? null : targetReference(history, target);
			const path = target.kind === 'worktree' ? target.path : branch?.reference.worktree;
			if (path === undefined || path === null) return UNCHANGED;
			const place = host.places().get(path);
			if (place !== undefined) {
				host.showWorkspace(place.workspaceId);
				return COMPLETED;
			}
			const { workspaceId } = git.session;
			return host.worktrees === null
				? UNCHANGED
				: host.worktrees.open({ path, repository, workspaceId });
		},
		switch: async (context, target) => {
			const { history } = git;
			const reference =
				history === null ? null : (targetReference(history, target)?.reference ?? null);
			if (reference === null || reference.kind === 'tag') return look(context, target);
			return reference.kind === 'remote-branch'
				? switchToRemote(context, reference)
				: settled(await switchToBranch(context, reference));
		},
	};
}
