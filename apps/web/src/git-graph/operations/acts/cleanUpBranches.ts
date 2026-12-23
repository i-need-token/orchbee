import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import { gitGraphOperationsMessages } from '@orchbee/i18n';

import type { ReadHistory } from '../../model/shown-history';
import { CANCELLED, COMPLETED } from '../constants/graph-act-results';
import { checkedBranches, describeCleanUp, type CleanUpChoices } from '../describe/clean-up-dialog';
import { BranchCleanUp } from '../facts/branch-clean-up';
import type { GraphGit } from '../GraphGit';
import { branchReturn } from './branchReturn';
import { fetchAll } from './fetchAll';

const messages = gitGraphOperationsMessages;

/** Deletes the branches a person leaves checked in a list, with one way back for all of them. */
export async function cleanUpBranches(
	git: GraphGit,
	context: ActionExecutionContext,
	first: CleanUpChoices = { picked: new Map() },
): Promise<ActionResult<void>> {
	const { repository } = git;
	let known: { readonly cleanUp: BranchCleanUp; readonly history: ReadHistory } | null = null;
	const cleanUpOf = (history: ReadHistory): BranchCleanUp => {
		if (known?.history !== history) known = { cleanUp: new BranchCleanUp(history), history };
		return known.cleanUp;
	};
	const answer = await git.ask<CleanUpChoices, 'fetch'>(context, first, (view, choices, change) =>
		describeCleanUp(view, cleanUpOf(view.history), git.host.places(), choices, change),
	);
	if (answer === null) return CANCELLED;
	const { button, choices, view } = answer;
	if (button === 'fetch') {
		const fetched = await fetchAll(git, context, true);
		return fetched === COMPLETED ? cleanUpBranches(git, context, choices) : fetched;
	}
	const { history } = view;
	const branches = checkedBranches(view, cleanUpOf(history), choices);
	const references = branches.map(({ reference }) => reference);
	// Git deletes a branch wherever it is by then, also with commits nobody was told of.
	if (!(await git.areStillThere(references, context.signal))) return git.tellStale();
	const { made, result } = await git.changeEach(
		context,
		branches.map(({ needsForce, reference }) => ({
			force: needsForce,
			name: reference.short,
			op: 'branch-delete',
			repository,
		})),
		'delete',
	);
	const gone = references.slice(0, made);
	if (gone.length > 0) {
		git.undo.offer(
			git.say(messages.cleanDone, { count: gone.length, name: gone[0]?.short ?? '' }),
			{
				kind: 'runs',
				mutations: gone.flatMap((reference) => {
					const { branch, upstream } = branchReturn(repository, history, reference);
					return [branch, ...upstream];
				}),
			},
		);
	}
	return result;
}
