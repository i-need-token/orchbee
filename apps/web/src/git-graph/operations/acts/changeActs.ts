import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import { gitGraphOperationsMessages } from '@orchbee/i18n';

import { readFilePathRules, relativeFilePath } from '../../../file-session';
import { CANCELLED, COMPLETED, UNCHANGED } from '../constants/graph-act-results';
import {
	describeDiscard,
	describeStash,
	type DiscardChoices,
	type StashChoices,
} from '../describe/change-dialogs';
import type { GraphGit } from '../GraphGit';
import type { GraphActRuns, GraphActTarget } from '../types/graph-act';
import { targetStash } from '../utils/graph-act-targets';
import { setAside } from './setAside';

const messages = gitGraphOperationsMessages;

/** The acts on what is not committed, and on what was put aside. */
export function changeActs(
	git: GraphGit,
): Pick<
	GraphActRuns,
	'apply-stash' | 'discard' | 'drop-stash' | 'pop-stash' | 'show-changes' | 'stash'
> {
	const { host, repository } = git;

	const takeOut = async (
		context: ActionExecutionContext,
		target: GraphActTarget,
		op: 'stash-apply' | 'stash-pop',
	): Promise<ActionResult<void>> => {
		const stash = git.history === null ? null : targetStash(git.history, target);
		if (stash === null) return UNCHANGED;
		const { commit, index } = stash;
		return git.change(context, { commit, index, op, repository, staged: false }, 'stash');
	};

	return {
		'apply-stash': (context, target) => takeOut(context, target, 'stash-apply'),
		discard: async (context) => {
			const answer = await git.ask<DiscardChoices>(
				context,
				{ untracked: false },
				(view, choices, change) => describeDiscard(view, choices, change),
			);
			if (answer === null) return CANCELLED;
			const { untracked } = answer.choices;
			const aside = await setAside(git, context, { activity: 'other', untracked });
			if (aside === null) return UNCHANGED;
			const { commit, index } = aside;
			const dropped = await git.change(context, { commit, index, op: 'stash-drop', repository });
			if (dropped !== COMPLETED) return dropped;
			const message = git.say(messages.discardTitle);
			git.undo.offer(git.say(messages.discardDone), {
				kind: 'runs',
				mutations: [
					{ commit, message, op: 'stash-store', repository },
					{ commit, index: 0, op: 'stash-pop', repository, staged: true },
				],
			});
			return COMPLETED;
		},
		'drop-stash': async (context, target) => {
			const stash = git.history === null ? null : targetStash(git.history, target);
			if (stash === null) return UNCHANGED;
			const { commit, index, message } = stash;
			const dropped = await git.change(context, { commit, index, op: 'stash-drop', repository });
			if (dropped !== COMPLETED) return dropped;
			const name = git.say(messages.commitName, { subject: message });
			git.undo.offer(git.say(messages.stashDone, { name }), {
				kind: 'runs',
				mutations: [{ commit, message, op: 'stash-store', repository }],
			});
			return COMPLETED;
		},
		'pop-stash': (context, target) => takeOut(context, target, 'stash-pop'),
		'show-changes': () => {
			host.notifications.showChanges(git.session.workspaceId);
			return Promise.resolve(COMPLETED);
		},
		stash: async (context) => {
			const { session } = git;
			const rules = await readFilePathRules(session, context.signal);
			const unsaved = (): readonly string[] =>
				rules === null ? [] : host.unsavedFiles.list(session, repository, rules);
			const paths = unsaved();
			const names =
				rules === null ? [] : paths.map((path) => relativeFilePath(path, repository, rules));
			const answer = await git.ask<StashChoices>(
				context,
				{ message: '', save: true, untracked: true },
				(view, choices, change) => describeStash(view, names, choices, change),
			);
			if (answer === null) return CANCELLED;
			const { message, save, untracked } = answer.choices;
			if (save && rules !== null && paths.length > 0) {
				await host.unsavedFiles.save(session, paths, rules);
				// A file that cannot be saved tells so itself, and its text would stay out of the stash.
				if (unsaved().length > 0) return UNCHANGED;
			}
			const said = message.trim();
			return git.change(
				context,
				{
					message: said === '' ? undefined : said,
					op: 'stash-push',
					repository,
					staged: false,
					untracked,
				},
				'stash',
			);
		},
	};
}
