import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import { gitGraphOperationsMessages } from '@orchbee/i18n';

import type { GitMutation } from '../../../file-session';
import type { GraphReference } from '../../model/graphReferences';
import { CANCELLED, COMPLETED, UNCHANGED } from '../constants/graph-act-results';
import {
	deletableUpstream,
	describeDeleteBranch,
	describeDeleteRemoteBranch,
	describeMoveBranch,
	describeRename,
	describeUpstream,
	type DeleteBranchChoices,
	type MoveBranchChoices,
	type UpstreamChoices,
} from '../describe/branch-dialogs';
import { checkedName } from '../describe/graph-dialog-parts';
import { commitsLeftBehind } from '../facts/commits-left-behind';
import { deletionNeedsForce } from '../facts/deletionNeedsForce';
import { referencePoint, type GraphPoint, type NamedPoint } from '../facts/graph-points';
import { movableBranches } from '../facts/movableBranches';
import type { GraphGit } from '../GraphGit';
import type { GraphActRuns, GraphActTarget } from '../types/graph-act';
import { targetPoint, targetReference } from '../utils/graph-act-targets';
import { branchReturn } from './branchReturn';
import { cleanUpBranches } from './cleanUpBranches';
import { moveBranch } from './moveBranch';

const messages = gitGraphOperationsMessages;

const HEADS = 'refs/heads/';

/** The acts on a branch that is not switched to. */
export function branchActs(
	git: GraphGit,
): Pick<
	GraphActRuns,
	'clean-up' | 'delete-branch' | 'delete-remote-branch' | 'move-branch' | 'rename' | 'upstream'
> {
	const { repository } = git;

	/** Deletes a branch on its remote, unless it is no longer where the person saw it. */
	const deletionOnRemote = ({ commit, local, remote }: GraphReference): GitMutation => ({
		force: 'lease',
		op: 'push-refs',
		refs: [{ expected: commit, target: `${HEADS}${local}` }],
		remote: remote ?? '',
		repository,
		setUpstream: false,
	});

	/** Puts it back there, unless something else has its name by then. */
	const returnToRemote = ({ commit, local, remote }: GraphReference): GitMutation => ({
		force: 'lease',
		op: 'push-refs',
		refs: [{ source: commit, target: `${HEADS}${local}` }],
		remote: remote ?? '',
		repository,
		setUpstream: false,
	});

	const deleteBranch = async (
		context: ActionExecutionContext,
		target: GraphActTarget,
	): Promise<ActionResult<void>> => {
		const answer = await git.ask<DeleteBranchChoices>(
			context,
			{ remote: false },
			(view, choices, change) => {
				const point = targetReference(view.history, target);
				return point === null ? null : describeDeleteBranch(view, point, choices, change);
			},
		);
		const point = answer === null ? null : targetReference(answer.view.history, target);
		if (answer === null || point === null) return CANCELLED;
		const { history } = answer.view;
		const { reference } = point;
		const { short } = reference;
		// Git deletes a branch wherever it is by then, also with commits nobody was told of.
		if (!(await git.areStillThere([reference], context.signal))) return git.tellStale();
		const deleted = await git.change(context, {
			force: deletionNeedsForce(history, point),
			name: short,
			op: 'branch-delete',
			repository,
		});
		if (deleted !== COMPLETED) return deleted;
		const there = answer.choices.remote ? deletableUpstream(history, reference) : null;
		const gone =
			there !== null && (await git.change(context, deletionOnRemote(there), 'push')) === COMPLETED;
		const back = branchReturn(repository, history, reference);
		git.undo.offer(
			git.say(messages.deleteDone, {
				name: gone ? git.words.list([short, there.short]) : short,
			}),
			{
				kind: 'runs',
				mutations: [back.branch, ...(gone ? [returnToRemote(there)] : []), ...back.upstream],
			},
		);
		return COMPLETED;
	};

	return {
		'clean-up': (context) => cleanUpBranches(git, context),
		'delete-branch': deleteBranch,
		'delete-remote-branch': async (context, target) => {
			const answer = await git.ask(context, {}, (view) => {
				const point = targetReference(view.history, target);
				return point === null ? null : describeDeleteRemoteBranch(view, point);
			});
			const point = answer === null ? null : targetReference(answer.view.history, target);
			if (point === null) return CANCELLED;
			const { reference } = point;
			const deleted = await git.change(context, deletionOnRemote(reference), 'push');
			if (deleted !== COMPLETED) return deleted;
			git.undo.offer(git.say(messages.deleteDone, { name: reference.short }), {
				kind: 'runs',
				mutations: [returnToRemote(reference)],
			});
			return COMPLETED;
		},
		'move-branch': async (context, target) => {
			const { history } = git;
			const place = history === null ? null : targetPoint(history, target);
			if (history === null || place === null) return UNCHANGED;
			const given = target.kind === 'move';
			const name = given ? target.branch : movableBranches(history, place.commit)[0]?.name;
			const branch = name === undefined ? null : referencePoint(history, name);
			if (branch === null) return UNCHANGED;
			const move = (moving: NamedPoint, to: GraphPoint): Promise<ActionResult<void>> =>
				moveBranch(git, context, moving, {
					done: git.say(messages.moveDone, {
						branch: moving.reference.short,
						name: git.words.point(to),
					}),
					to: to.commit,
				});
			// A branch that only moves forward leaves nothing behind that there would be to ask about.
			if (given && commitsLeftBehind(history, branch, place).commits.length === 0) {
				return move(branch, place);
			}
			const answer = await git.ask<MoveBranchChoices>(
				context,
				{ branch: branch.reference.name },
				(view, choices, change) => {
					const to = targetPoint(view.history, target);
					return to === null ? null : describeMoveBranch(view, to, choices, given ? null : change);
				},
			);
			if (answer === null) return CANCELLED;
			const { choices, view } = answer;
			const moving = referencePoint(view.history, choices.branch);
			const to = targetPoint(view.history, target);
			return moving === null || to === null ? CANCELLED : move(moving, to);
		},
		rename: async (context, target) => {
			const branch = git.history === null ? null : targetReference(git.history, target);
			if (branch === null) return CANCELLED;
			const from = branch.reference.short;
			const answer = await git.ask(context, { name: from }, (view, choices, change) => {
				const point = targetReference(view.history, target);
				return point === null ? null : describeRename(view, point.reference, choices, change);
			});
			if (answer === null) return CANCELLED;
			const { name: to } = checkedName(answer.view, 'branch', answer.choices.name, from);
			return to === from
				? COMPLETED
				: git.change(context, { from, op: 'branch-rename-from', repository, to });
		},
		upstream: async (context, target) => {
			const { history } = git;
			const branch = history === null ? null : targetReference(history, target);
			if (history === null || branch === null) return CANCELLED;
			const { all, byName } = history.references;
			const { local, short, upstream } = branch.reference;
			const alike = all.find(
				(reference) => reference.kind === 'remote-branch' && reference.local === local,
			);
			const followed = upstream !== null && byName.has(upstream) ? upstream : null;
			const answer = await git.ask<UpstreamChoices>(
				context,
				{ upstream: followed ?? alike?.name ?? '' },
				(view, choices, change) => {
					const point = targetReference(view.history, target);
					return point === null ? null : describeUpstream(view, point.reference, choices, change);
				},
			);
			if (answer === null) return CANCELLED;
			const { upstream: chosen } = answer.choices;
			return git.change(context, {
				name: short,
				op: 'branch-upstream',
				repository,
				upstream: chosen === '' ? undefined : chosen,
			});
		},
	};
}
