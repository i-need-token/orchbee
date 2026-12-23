import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import { gitGraphOperationsMessages, type MessageDescriptor } from '@orchbee/i18n';

import type { GitMutation } from '../../../file-session';
import type { ReadHistory } from '../../model/shown-history';
import { CANCELLED } from '../constants/graph-act-results';
import {
	appliedSides,
	describePick,
	describeRevert,
	type AppliedCommits,
	type ApplyChoices,
} from '../describe/apply-dialogs';
import type { GraphDialogView } from '../describe/graph-dialog-parts';
import type { GraphHead } from '../facts/graph-points';
import type { GraphGit } from '../GraphGit';
import type { GraphActRuns, GraphActTarget } from '../types/graph-act';
import type { GraphDialogContent } from '../types/graph-dialog';
import { targetCommits } from '../utils/graph-act-targets';

const messages = gitGraphOperationsMessages;

interface Applying {
	readonly describe: (
		view: GraphDialogView,
		applied: AppliedCommits,
		choices: ApplyChoices,
		change: (changed: Partial<ApplyChoices>) => void,
	) => GraphDialogContent;
	readonly done: MessageDescriptor;
	readonly kind: 'pick' | 'revert';
	readonly operation: 'cherry-pick' | 'revert';
}

const PICK: Applying = {
	describe: describePick,
	done: messages.pickDone,
	kind: 'pick',
	operation: 'cherry-pick',
};
const REVERT: Applying = {
	describe: describeRevert,
	done: messages.revertDone,
	kind: 'revert',
	operation: 'revert',
};

/**
 * The commits of a target in the order they are applied: the oldest first to copy them, the latest
 * first to take them back; null once one of them is gone.
 */
function appliedCommits(
	{ index }: ReadHistory,
	target: GraphActTarget,
	kind: Applying['kind'],
): readonly string[] | null {
	const rows = targetCommits(target).map((commit) => index.rowOf(commit));
	if (rows.length === 0 || rows.some((row) => row < 0)) return null;
	rows.sort((one, other) => (kind === 'pick' ? other - one : one - other));
	return rows.map((row) => index.nameOf(row));
}

/** The acts that apply what commits changed to the branch checked out, or take it back there. */
export function applyActs(git: GraphGit): Pick<GraphActRuns, 'pick' | 'revert'> {
	const { repository } = git;

	const apply = async (
		context: ActionExecutionContext,
		target: GraphActTarget,
		{ describe, done, kind, operation }: Applying,
	): Promise<ActionResult<void>> => {
		const appliedTo = (history: ReadHistory, head: GraphHead): AppliedCommits | null => {
			const commits = appliedCommits(history, target, kind);
			return commits === null ? null : { commits, head };
		};
		const answer = await git.askOnBranch<ApplyChoices>(
			context,
			{ commit: true, mainline: 1, origin: false },
			(view, choices, change) => {
				const applied = appliedTo(view.history, view.head);
				return applied === null ? null : describe(view, applied, choices, change);
			},
		);
		const applied = answer === null ? null : appliedTo(answer.view.history, answer.head);
		if (answer === null || applied === null) return CANCELLED;
		const { choices, head, view } = answer;
		const { commit, origin } = choices;
		const { commits } = applied;
		const [first = ''] = commits;
		const count = commits.length;
		const branch = head.reference.short;
		const name = view.words.commit(first);
		const change = {
			commit,
			commits,
			mainline: appliedSides(view, applied).length > 0 ? choices.mainline : undefined,
			repository,
		};
		const mutation: GitMutation =
			kind === 'pick'
				? { ...change, op: 'pick', recordOrigin: commit && origin }
				: { ...change, op: 'revert' };
		return git.changeHead(context, {
			activity: kind,
			done: view.words.say(done, { branch, count, name }),
			head,
			mutation,
			// Git goes on with a revert that the person commits, but not with a copy.
			pauses: !commit,
			stops:
				commit || kind === 'revert'
					? git.stopping(operation, {
							branch,
							name: count === 1 ? name : view.words.say(messages.commitSeveral, { count }),
						})
					: null,
		});
	};

	return {
		pick: (context, target) => apply(context, target, PICK),
		revert: (context, target) => apply(context, target, REVERT),
	};
}
