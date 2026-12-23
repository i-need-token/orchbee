import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import { gitGraphOperationsMessages } from '@orchbee/i18n';

import type { GitRewriteStep } from '../../../file-session';
import type { ReadHistory } from '../../model/shown-history';
import { CANCELLED, UNCHANGED } from '../constants/graph-act-results';
import { hasTrackedChanges, type GraphDialogView } from '../describe/graph-dialog-parts';
import {
	combineSteps,
	describeCombine,
	describeEdit,
	describeRemove,
	describeReword,
	editedMessage,
	effectivePlan,
	joinedMessage,
	planSteps,
	rewrittenBy,
	unchangedPlan,
	type MessageChoices,
	type PlanChoices,
} from '../describe/rewrite-dialogs';
import { combinedCommits } from '../facts/combinedCommits';
import type { GraphHead } from '../facts/graph-points';
import { rewriteRange, type RewriteRange } from '../facts/rewriteRange';
import type { GraphGit } from '../GraphGit';
import type { GraphActRuns, GraphActTarget } from '../types/graph-act';
import { targetCommits } from '../utils/graph-act-targets';

const messages = gitGraphOperationsMessages;

/** A change of older commits, once the person agreed to it. */
interface Rewriting {
	readonly done: string;
	/** The commit that takes the place of the one chosen, by how far it is below the branch's end. */
	readonly follows?: number | undefined;
	readonly range: RewriteRange;
	/** The oldest commits of the range as they are applied. */
	readonly steps: readonly GitRewriteStep[];
	readonly view: GraphDialogView;
}

/** The commits of a target, the latest first. */
function latestFirst({ index }: ReadHistory, target: GraphActTarget): readonly string[] {
	return [...targetCommits(target)].sort((one, other) => index.rowOf(one) - index.rowOf(other));
}

/** What has to be made again for some commits to change; null where they cannot any more. */
function rangeOf(
	history: ReadHistory,
	head: GraphHead,
	commits: readonly string[],
): RewriteRange | null {
	if (commits.length === 0) return null;
	const range = rewriteRange(history, head, commits);
	return range.kind === 'range' ? range : null;
}

/** The acts that change commits of the branch checked out where they are. */
export function rewriteActs(
	git: GraphGit,
): Pick<GraphActRuns, 'combine' | 'edit' | 'remove' | 'reword'> {
	const { repository } = git;

	const rewrite = (
		context: ActionExecutionContext,
		{ done, follows, range, steps, view }: Rewriting,
	): Promise<ActionResult<void>> => {
		const { base, head } = range;
		return git.changeHead(context, {
			activity: 'rewrite',
			done,
			follows,
			head,
			mutation: {
				autostash: hasTrackedChanges(view.summary),
				base: base ?? undefined,
				head: head.commit,
				op: 'rewrite',
				repository,
				steps,
			},
			stops: {
				operation: 'rebase',
				title: git.say(messages.bannerRewriting, { branch: head.reference.short }),
			},
		});
	};

	return {
		combine: async (context, target) => {
			const answer = await git.askOnBranch<MessageChoices>(
				context,
				{ message: null },
				(view, choices, change) => {
					const commits = combinedCommits(view.history, targetCommits(target));
					const range = rangeOf(view.history, view.head, commits);
					return range === null ? null : describeCombine(view, range, commits, choices, change);
				},
			);
			if (answer === null) return CANCELLED;
			const { choices, head, view } = answer;
			const commits = combinedCommits(view.history, targetCommits(target));
			const range = rangeOf(view.history, head, commits);
			if (range === null) return CANCELLED;
			const message = joinedMessage(view, commits, choices.message) ?? '';
			const [latest = ''] = commits;
			return rewrite(context, {
				done: git.say(messages.combineDone, { count: commits.length }),
				follows: range.commits.indexOf(latest),
				range,
				steps: combineSteps(commits, message),
				view,
			});
		},
		edit: async (context, target) => {
			let end: string | null = null;
			const answer = await git.askOnBranch<Partial<PlanChoices>>(
				context,
				{},
				(view, choices, change) => {
					const range = rangeOf(view.history, view.head, targetCommits(target));
					end ??= view.head.commit;
					// A branch that got another commit meanwhile is another list to plan with.
					if (range === null || end !== view.head.commit) return null;
					return describeEdit(view, range, { plan: choices.plan ?? unchangedPlan(range) }, change);
				},
			);
			if (answer === null) return CANCELLED;
			const { choices, head, view } = answer;
			const range = rangeOf(view.history, head, targetCommits(target));
			if (range === null) return CANCELLED;
			const plan = effectivePlan(view, choices.plan ?? unchangedPlan(range));
			const count = rewrittenBy(range, plan).length;
			if (count === 0) return UNCHANGED;
			return rewrite(context, {
				done: git.say(messages.editDone, { branch: head.reference.short, count }),
				range,
				steps: planSteps(view, plan),
				view,
			});
		},
		remove: async (context, target) => {
			const answer = await git.askOnBranch(context, {}, (view) => {
				const commits = latestFirst(view.history, target);
				const range = rangeOf(view.history, view.head, commits);
				return range === null ? null : describeRemove(view, range, commits);
			});
			if (answer === null) return CANCELLED;
			const { head, view } = answer;
			const commits = latestFirst(view.history, target);
			const range = rangeOf(view.history, head, commits);
			const [latest = ''] = commits;
			if (range === null) return CANCELLED;
			const removed = new Set(commits);
			return rewrite(context, {
				done: view.words.say(messages.removeDone, {
					branch: head.reference.short,
					count: commits.length,
					name: view.words.commit(latest),
				}),
				range,
				steps: range.commits
					.slice(range.commits.indexOf(latest))
					.reverse()
					.map((commit) => ({ action: removed.has(commit) ? 'drop' : 'pick', commit })),
				view,
			});
		},
		reword: async (context, target) => {
			const [commit = ''] = targetCommits(target);
			const answer = await git.askOnBranch<MessageChoices>(
				context,
				{ message: null },
				(view, choices, change) => {
					const range = rangeOf(view.history, view.head, [commit]);
					return range === null ? null : describeReword(view, range, commit, choices, change);
				},
			);
			const range = answer === null ? null : rangeOf(answer.view.history, answer.head, [commit]);
			if (answer === null || range === null) return CANCELLED;
			const { choices, view } = answer;
			const message = editedMessage(view, commit, choices.message) ?? '';
			// The old message again would only make the same commits under other names.
			if (message === editedMessage(view, commit, null)) return UNCHANGED;
			return rewrite(context, {
				done: git.say(messages.rewordDone),
				follows: range.commits.indexOf(commit),
				range,
				steps: [{ action: 'reword', commit, message }],
				view,
			});
		},
	};
}
