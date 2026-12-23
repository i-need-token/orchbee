import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import { gitGraphOperationsMessages } from '@orchbee/i18n';

import { filePathName, type GitGraphStash } from '../../../file-session';
import { CANCELLED, COMPLETED, UNCHANGED } from '../constants/graph-act-results';
import { describeAbort, describeBringBack } from '../describe/change-dialogs';
import type { GraphGit } from '../GraphGit';
import type { GraphUndoStep } from '../GraphUndo';
import type { GraphActRuns } from '../types/graph-act';
import { isInTheWay } from '../utils/graph-git-failures';
import type { StoppingOperation } from '../utils/operationWord';
import { changeWithout } from './changeWithout';

const messages = gitGraphOperationsMessages;

/** How many of the files left to decide about a card names. */
const NAMED_FILES = 2;

/** The acts on an operation in progress, and the one that takes a change back. */
export function operationActs(
	git: GraphGit,
): Pick<GraphActRuns, 'abort' | 'continue' | 'skip' | 'undo'> {
	const { repository } = git;

	const inProgress = (): StoppingOperation | null => {
		const operation = git.summary?.operation ?? 'none';
		return operation === 'none' ? null : operation;
	};

	const goOn = (
		context: ActionExecutionContext,
		action: 'continue' | 'skip',
	): Promise<ActionResult<void>> => {
		const operation = inProgress();
		return operation === null ? Promise.resolve(UNCHANGED) : git.goOn(context, operation, action);
	};

	/** Stages what is settled and goes on, or says what is left to decide. */
	const finish = async (context: ActionExecutionContext): Promise<ActionResult<void>> => {
		if (inProgress() === null) return UNCHANGED;
		const files = await git.operations.files(context.signal);
		const { left, settled } = files ?? { left: [], settled: [] };
		if (left.length > 0) {
			const { rules } = git.model.state();
			const names = left
				.slice(0, NAMED_FILES)
				.map((path) => (rules === null ? path : filePathName(path, rules)));
			return git.tell(
				messages.bannerLeft,
				'warning',
				{ count: left.length, files: git.words.list(names) },
				{ act: 'show-changes', label: messages.bannerOpen, target: { kind: 'uncommitted' } },
			);
		}
		if (settled.length > 0) {
			const staged = await git.change(context, { op: 'stage', paths: settled, repository });
			if (staged !== COMPLETED) return staged;
		}
		return goOn(context, 'continue');
	};

	/**
	 * Moves the branch back and lets the uncommitted changes, which came back with conflicts, come out
	 * of their stash as they were.
	 */
	const bringBack = async (
		context: ActionExecutionContext,
		{ from, to }: Extract<GraphUndoStep, { kind: 'head' }>,
		{ commit, index }: Pick<GitGraphStash, 'commit' | 'index'>,
	): Promise<ActionResult<void>> => {
		const answer = await git.ask(context, {}, (view) =>
			view.history.graph.head.commit === to ? describeBringBack(view, from) : null,
		);
		if (answer === null) return CANCELLED;
		const { result } = await git.changeEach(context, [
			{ commit: from, head: to, mode: 'hard', op: 'reset', repository },
			{ commit, index, op: 'stash-pop', repository, staged: false },
		]);
		return result;
	};

	/** Moves the branch back, unless something else came after the change. */
	const moveBack = async (
		context: ActionExecutionContext,
		step: Extract<GraphUndoStep, { kind: 'head' }>,
	): Promise<ActionResult<void>> => {
		const { aside, branch, from, mode, to } = step;
		const now = await git.now(context.signal);
		if (now.kind === 'error') return git.settle(now.error);
		const { head, stashes } = now.value;
		if (head.branch !== branch) return git.tell(messages.undoMovedDetached, 'warning');
		if (head.commit !== to) {
			return git.tell(
				messages.undoMoved,
				'warning',
				{ branch: git.history?.references.byName.get(branch)?.short ?? branch },
				{
					act: 'positions',
					label: messages.undoPositions,
					target: { kind: 'reference', name: branch },
				},
			);
		}
		if (aside !== null) {
			const stash = stashes.find(({ commit }) => commit === aside);
			// Whoever deleted it goes on with the files as they are.
			return stash === undefined
				? git.tell(messages.undoMovedDetached, 'warning')
				: bringBack(context, step, stash);
		}
		const mutation = { commit: from, head: to, mode, op: 'reset', repository } as const;
		const result = await git.run(context, mutation, 'other');
		if (result.kind === 'ok') return COMPLETED;
		if (!isInTheWay(result.error)) return git.settle(result.error);
		const made = await changeWithout(git, context, { activity: 'other', mutation, stay: false });
		return made ? COMPLETED : UNCHANGED;
	};

	return {
		abort: async (context) => {
			const operation = inProgress();
			if (operation === null) return UNCHANGED;
			const answer = await git.ask(context, {}, (view) =>
				view.summary?.operation === operation ? describeAbort(view, operation) : null,
			);
			return answer === null
				? CANCELLED
				: git.change(context, { action: 'abort', op: 'sequence', operation, repository });
		},
		continue: finish,
		skip: (context) => goOn(context, 'skip'),
		undo: async (context, target) => {
			const step = target.kind === 'change' ? git.undo.take(target.change) : null;
			if (step === null) return UNCHANGED;
			if (step.kind === 'head') return moveBack(context, step);
			const { result } = await git.changeEach(context, step.mutations);
			return result;
		},
	};
}
