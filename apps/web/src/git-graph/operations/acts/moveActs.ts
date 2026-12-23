import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import { gitGraphOperationsMessages } from '@orchbee/i18n';

import type { ReadHistory } from '../../model/shown-history';
import { CANCELLED, COMPLETED, UNCHANGED } from '../constants/graph-act-results';
import { checkedName } from '../describe/graph-dialog-parts';
import {
	branchPositions,
	chosenPosition,
	describePositions,
	describeReset,
	resetGoesBack,
	resetMode,
	resetModes,
	type PositionChoices,
	type ResetChoices,
	type ResetMode,
} from '../describe/reset-dialogs';
import { commitPoint, parentRows, type GraphHead, type GraphPoint } from '../facts/graph-points';
import type { GraphGit } from '../GraphGit';
import type { GraphActRuns, GraphActTarget } from '../types/graph-act';
import { targetBranch, targetPoint } from '../utils/graph-act-targets';
import { moveBranch } from './moveBranch';

const messages = gitGraphOperationsMessages;

/** The way a move of the branch is undone: the files stay where it left them alone itself. */
const UNDONE_BY = {
	hard: 'keep',
	keep: 'keep',
	mixed: 'mixed',
	soft: 'soft',
} as const satisfies Record<ResetMode, 'keep' | 'mixed' | 'soft'>;

/** A name for a branch at an earlier place of another one, which nothing has yet. */
function earlierName({ references }: ReadHistory, branch: string): string {
	const taken = new Set(references.all.map(({ short }) => short));
	const wanted = `${branch}-earlier`;
	let name = wanted;
	for (let count = 2; taken.has(name); count += 1) name = `${wanted}-${count}`;
	return name;
}

/** The acts that move the branch checked out to another commit. */
export function moveActs(git: GraphGit): Pick<GraphActRuns, 'positions' | 'reset' | 'take-back'> {
	const { repository } = git;

	/** Where the branch goes: what was chosen, or for its latest commit the one before that. */
	const destination = (
		history: ReadHistory,
		head: GraphHead,
		target: GraphActTarget,
		last: boolean,
	): GraphPoint | null => {
		const point = targetPoint(history, target);
		if (!last || point === null) return point;
		if (point.commit !== head.commit) return null;
		const [parent = -1] = parentRows(history, point.row);
		return parent < 0 ? null : commitPoint(history, history.index.nameOf(parent));
	};

	const move = async (
		context: ActionExecutionContext,
		target: GraphActTarget,
		last: boolean,
	): Promise<ActionResult<void>> => {
		const answer = await git.askOnBranch<ResetChoices>(
			context,
			{ mode: null },
			(view, choices, change) => {
				const { head: from, history } = view;
				const to = destination(history, from, target, last);
				return to === null ? null : describeReset(view, { from, last, to }, choices, change);
			},
		);
		const to = answer === null ? null : destination(answer.view.history, answer.head, target, last);
		if (answer === null || to === null) return CANCELLED;
		const { choices, head, view } = answer;
		const { history, words } = view;
		const back = resetGoesBack(history, { from: head, to });
		const mode = resetMode(resetModes(view, { from: head, last, to }), choices);
		const names = { branch: head.reference.short, name: words.point(to) };
		return git.changeHead(context, {
			activity: 'other',
			done: last
				? words.say(messages.resetTakeBackDone, { name: words.commit(head.commit) })
				: words.say(back ? messages.resetBackDone : messages.moveDone, names),
			head,
			mutation: { commit: to.commit, head: head.commit, mode, op: 'reset', repository },
			stops: null,
			undo: UNDONE_BY[mode],
		});
	};

	return {
		positions: async (context, target) => {
			const { history } = git;
			const first = history === null ? null : targetBranch(history, target);
			if (history === null || first === null) return UNCHANGED;
			const { name: fullName, short } = first.reference;
			const asked = { kind: 'reference', name: fullName } as const;
			const answer = await git.ask<PositionChoices, 'back'>(
				context,
				{ chosen: null, name: earlierName(history, short) },
				(view, choices, change) => {
					const now = targetBranch(view.history, asked);
					return now === null ? null : describePositions(view, now, choices, change);
				},
			);
			const branch = answer === null ? null : targetBranch(answer.view.history, asked);
			if (answer === null || branch === null) return CANCELLED;
			const { button, choices, view } = answer;
			const position = chosenPosition(branchPositions(view, branch), choices);
			if (position === null) return CANCELLED;
			const { commit } = position;
			if (button === 'back') {
				const name = view.words.commit(commit);
				const done = view.words.say(messages.moveDone, { branch: short, name });
				return fullName === view.history.graph.head.branch
					? git.changeHead(context, {
							activity: 'other',
							done,
							head: branch,
							mutation: { commit, head: branch.commit, mode: 'keep', op: 'reset', repository },
							stops: null,
						})
					: moveBranch(git, context, branch, { done, to: commit });
			}
			const { name } = checkedName(view, 'branch', choices.name);
			const mutation = {
				checkout: false,
				name,
				op: 'branch-create',
				repository,
				start: commit,
			} as const;
			const created = await git.change(context, mutation);
			// What was lost from the graph is there again.
			if (created === COMPLETED) git.model.goToOnceRead(commit);
			return created;
		},
		reset: (context, target) => move(context, target, false),
		'take-back': (context, target) => move(context, target, true),
	};
}
