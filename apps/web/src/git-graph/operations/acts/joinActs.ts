import { gitGraphOperationsMessages } from '@orchbee/i18n';

import type { GitMutation } from '../../../file-session';
import { CANCELLED } from '../constants/graph-act-results';
import { hasTrackedChanges } from '../describe/graph-dialog-parts';
import {
	describeMerge,
	describeRebase,
	squashMessage,
	type MergeChoices,
} from '../describe/join-dialogs';
import { revisionOf } from '../facts/graph-points';
import { mergeFacts, rebaseFacts } from '../facts/join-facts';
import type { GraphGit } from '../GraphGit';
import type { GraphActRuns } from '../types/graph-act';
import { targetPoint } from '../utils/graph-act-targets';

const messages = gitGraphOperationsMessages;

/** The acts that bring another branch and the one checked out together. */
export function joinActs(git: GraphGit): Pick<GraphActRuns, 'merge' | 'rebase'> {
	const { repository } = git;
	return {
		merge: async (context, target) => {
			const answer = await git.askOnBranch<MergeChoices>(
				context,
				{ always: false, autostash: true, message: null, way: 'merge' },
				(view, choices, change) => {
					const theirs = targetPoint(view.history, target);
					const facts = theirs === null ? null : mergeFacts(view.history, view.head, theirs);
					return facts === null ? null : describeMerge(view, facts, choices, change);
				},
			);
			const theirs = answer === null ? null : targetPoint(answer.view.history, target);
			const facts =
				answer === null || theirs === null
					? null
					: mergeFacts(answer.view.history, answer.head, theirs);
			if (answer === null || facts === null) return CANCELLED;
			const { choices, head, view } = answer;
			const { always, autostash, message, way } = choices;
			const names = { branch: head.reference.short, name: view.words.point(facts.theirs) };
			const staged = way === 'stage';
			const mutation: GitMutation = {
				autostash: autostash && hasTrackedChanges(view.summary),
				commit: !staged,
				fastForward: staged || (way === 'merge' && always) ? 'never' : 'allow',
				message: way === 'squash' ? (squashMessage(view, facts, message) ?? '') : undefined,
				op: 'merge-with',
				repository,
				revision: revisionOf(view.history, facts.theirs),
				squash: way === 'squash',
			};
			return git.changeHead(context, {
				activity: 'merge',
				done: view.words.say(messages.mergeDone, names),
				head,
				mutation,
				pauses: staged,
				// Everything in one commit is no merge to Git, which so keeps nothing to go on with.
				stops: way === 'squash' ? null : git.stopping('merge', names),
			});
		},
		rebase: async (context, target) => {
			const answer = await git.askOnBranch(context, {}, (view) => {
				const onto = targetPoint(view.history, target);
				const facts = onto === null ? null : rebaseFacts(view.history, view.head, onto);
				return facts === null ? null : describeRebase(view, facts);
			});
			const onto = answer === null ? null : targetPoint(answer.view.history, target);
			if (answer === null || onto === null) return CANCELLED;
			const { head, view } = answer;
			const names = { branch: head.reference.short, name: view.words.point(onto) };
			return git.changeHead(context, {
				activity: 'rebase',
				done: view.words.say(messages.rebaseDone, names),
				head,
				mutation: {
					autostash: hasTrackedChanges(view.summary),
					onto: revisionOf(view.history, onto),
					op: 'rebase-onto',
					repository,
				},
				stops: git.stopping('rebase', names),
			});
		},
	};
}
