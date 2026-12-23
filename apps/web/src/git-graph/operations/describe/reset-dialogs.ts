import { gitGraphOperationsMessages } from '@orchbee/i18n';

import type { GitRepositorySummary } from '../../../file-session';
import type { ReadHistory } from '../../model/shown-history';
import { commitsLeftBehind } from '../facts/commits-left-behind';
import {
	parentRows,
	type GraphHead,
	type GraphPoint,
	type NamedPoint,
} from '../facts/graph-points';
import type { GraphDialogBlock, GraphDialogContent, GraphPositionRow } from '../types/graph-dialog';
import { shortCommit } from '../utils/shortCommit';
import { gitCommand } from './git-command-line';
import {
	checkedName,
	commitsBlock,
	keptWords,
	filesBlock,
	hasTrackedChanges,
	type GraphDialogView,
} from './graph-dialog-parts';
import { positionCause } from './positionCause';

const messages = gitGraphOperationsMessages;

/** What becomes of the files as the branch checked out moves. */
export type ResetMode = 'hard' | 'keep' | 'mixed' | 'soft';

export interface ResetChoices {
	/** Null until one was chosen. */
	readonly mode: ResetMode | null;
}

/** A move of the branch checked out; `last` takes back its latest commit. */
export interface BranchMove {
	readonly from: GraphHead;
	readonly last: boolean;
	readonly to: GraphPoint;
}

/** Whether a branch would only go back, to a commit it was made on. */
export function resetGoesBack(
	{ distances }: ReadHistory,
	{ from, to }: Pick<BranchMove, 'from' | 'to'>,
): boolean {
	return distances.between(to.commit, from.commit)?.ahead === 0;
}

/**
 * What becomes of the files unless the person says otherwise. They stay as they are where a branch
 * goes back and loses commits, whose changes are then still there. They change with the branch where
 * others have what it leaves, where only a merge goes, and where it goes anywhere else.
 */
function usualMode(history: ReadHistory, move: BranchMove): ResetMode {
	const { from, last, to } = move;
	if (!resetGoesBack(history, move)) return 'keep';
	const { lost } = commitsLeftBehind(history, from, to);
	const holdsWork = [...(last ? [from.commit] : []), ...lost].some(
		(commit) => parentRows(history, history.index.rowOf(commit)).length < 2,
	);
	return holdsWork ? 'mixed' : 'keep';
}

/** Whether there may be uncommitted changes, which only a hard reset throws away. */
function mayLoseChanges(summary: GitRepositorySummary | null): boolean {
	return summary === null || hasTrackedChanges(summary);
}

type ResetModes = readonly [usual: ResetMode, ...others: ResetMode[]];

/** The ways to move a branch: the usual one, then the others by how much they change. */
export function resetModes(
	{ history, summary }: Pick<GraphDialogView, 'history' | 'summary'>,
	move: BranchMove,
): ResetModes {
	const usual = usualMode(history, move);
	const all: readonly ResetMode[] = [
		'mixed',
		...(resetGoesBack(history, move) ? (['soft'] as const) : []),
		'keep',
		// With nothing uncommitted it does what the one before it does.
		...(mayLoseChanges(summary) ? (['hard'] as const) : []),
	];
	return [usual, ...all.filter((mode) => mode !== usual)];
}

/** The way chosen, or the usual one. */
export function resetMode(modes: ResetModes, { mode }: ResetChoices): ResetMode {
	if (mode === null) return modes[0];
	// Once nothing is uncommitted any more there is nothing to discard either.
	return modes.includes(mode) ? mode : 'keep';
}

/** The files with uncommitted changes that a hard reset throws away. */
function lostFilesBlocks(view: GraphDialogView): readonly GraphDialogBlock[] {
	const { reads, summary, words } = view;
	const status = summary === null ? null : reads.status(summary);
	if (status?.kind !== 'read') return [];
	const paths = status.value.filter(({ x }) => x !== '?').map(({ path }) => path);
	return paths.length === 0
		? []
		: [
				filesBlock(view, paths, {
					id: 'files',
					text: words.say(messages.resetHardLoses, { count: paths.length }),
					tone: 'danger',
				}),
			];
}

/** The choice of what becomes of the files as the branch goes to `to`. */
function waysBlock(
	{ summary, words }: GraphDialogView,
	to: GraphPoint,
	{ mode, modes }: { readonly mode: ResetMode; readonly modes: ResetModes },
	change: (changed: Partial<ResetChoices>) => void,
): GraphDialogBlock {
	const name = words.point(to);
	const keeps = mayLoseChanges(summary) ? messages.resetKeepDetailStays : messages.resetKeepDetail;
	const ways: Readonly<Record<ResetMode, { readonly detail: string; readonly label: string }>> = {
		hard: {
			detail: words.say(messages.resetHardDetail, { name }),
			label: words.say(messages.resetHard),
		},
		keep: { detail: words.say(keeps, { name }), label: words.say(messages.resetKeep) },
		mixed: {
			detail: words.say(messages.resetMixedDetail),
			label: words.say(messages.resetMixed),
		},
		soft: {
			detail: words.say(messages.resetSoftDetail),
			label: words.say(messages.resetSoft),
		},
	};
	return {
		id: 'files-kept',
		kind: 'ways',
		label: words.say(messages.resetFiles),
		options: modes.map((id) => ({
			...ways[id],
			choose: () => change({ mode: id }),
			chosen: mode === id,
			destructive: id === 'hard',
			id,
			term: id,
		})),
	};
}

/**
 * Moving the branch checked out to another commit: the commits it leaves and who still has them, and
 * what becomes of the files.
 */
export function describeReset(
	view: GraphDialogView,
	move: BranchMove,
	choices: ResetChoices,
	change: (changed: Partial<ResetChoices>) => void,
): GraphDialogContent {
	const { history, words } = view;
	const { from, last, to } = move;
	const branch = from.reference.short;
	const name = words.point(to);
	const left = commitsLeftBehind(history, from, to);
	const count = left.commits.length;
	const kept = keptWords(view, left, branch);
	const comes = history.distances.between(to.commit, from.commit)?.ahead ?? 0;
	const back = comes === 0;
	// The title names the one commit already; a merge leaves with the commits it brought.
	const alone = last && count === 1;
	const modes = resetModes(view, move);
	const mode = resetMode(modes, choices);
	const hard = mode === 'hard';
	const submit = hard ? messages.resetSubmitHard : messages.resetSubmit;
	const takeBack = hard ? messages.resetTakeBackSubmitHard : messages.resetTakeBackSubmit;
	const title = back ? messages.resetBack : messages.resetTo;
	const gets = back ? null : words.say(messages.resetComes, { branch, count: comes });
	return {
		blocks: [
			...(count === 0 || alone
				? []
				: [
						commitsBlock(view, left.commits, {
							after: kept,
							id: 'commits',
							text: words.say(messages.resetLeaves, { branch, count }),
							tone: 'plain',
						}),
					]),
			waysBlock(view, to, { mode, modes }, change),
			...(hard ? lostFilesBlocks(view) : []),
			// What the commit changed stays in the files unless they go back as well.
			...(alone && left.keeper === null && (hard || mode === 'keep')
				? [{ id: 'kept', kind: 'note' as const, text: kept, tone: 'plain' as const }]
				: []),
		],
		command: gitCommand('reset', `--${mode}`, shortCommit(to.commit)),
		primary: {
			destructive: hard,
			label: last ? words.say(takeBack) : words.say(submit, { back: String(back) }),
		},
		summary: alone && left.keeper !== null ? kept : gets,
		title: last
			? words.say(messages.resetTakeBack, { name: words.commit(from.commit) })
			: words.say(title, { branch, name }),
	};
}

export interface PositionChoices {
	/** The place chosen, by its number from the latest on; null until one was. */
	readonly chosen: number | null;
	readonly name: string;
}

/** A place a branch was at, which can be gone back to. */
export interface BranchPosition {
	readonly commit: string;
	/** Its number from the latest on. */
	readonly place: number;
}

/** Where a branch was before; the one it was at last comes first. */
export function branchPositions(
	{ reads }: Pick<GraphDialogView, 'reads'>,
	branch: NamedPoint,
): readonly BranchPosition[] {
	const read = reads.positions(branch.reference.name);
	if (read.kind !== 'read') return [];
	return read.value
		.map(({ commit }, place) => ({ commit, place }))
		.filter(({ commit }) => commit !== branch.commit && !reads.isMissing(commit));
}

/** The place chosen, or the one the branch was at last. */
export function chosenPosition(
	positions: readonly BranchPosition[],
	{ chosen }: PositionChoices,
): BranchPosition | null {
	return positions.find(({ place }) => place === chosen) ?? positions[0] ?? null;
}

/** Everywhere a branch was, to get back what a reset or a rebase took away. */
export function describePositions(
	view: GraphDialogView,
	branch: NamedPoint,
	choices: PositionChoices,
	change: (changed: Partial<PositionChoices>) => void,
): GraphDialogContent<'back'> {
	const { history, reads, words } = view;
	const { short, worktree } = branch.reference;
	// Git does not move a branch below the feet of another working tree.
	const elsewhere = worktree !== null && branch.reference !== history.references.current;
	const read = reads.positions(branch.reference.name);
	const position = chosenPosition(branchPositions(view, branch), choices);
	const { block, typed } = checkedName(view, 'branch', choices.name);
	const note = (text: string, busy = false): GraphDialogBlock => ({
		busy,
		id: 'positions',
		kind: 'note',
		text,
		tone: 'plain',
	});
	const title = words.say(messages.positionsTitle, { branch: short });
	const primary = { disabled: true, label: words.say(messages.positionsSubmit) };
	if (read.kind === 'reading') {
		return {
			blocks: [note(words.say(messages.dialogReading), true)],
			command: null,
			primary,
			summary: null,
			title,
		};
	}
	if (read.kind === 'failed' || read.value.length === 0) {
		return {
			blocks: [note(words.say(messages.positionsEmpty, { branch: short }))],
			command: null,
			primary,
			summary: null,
			title,
		};
	}
	const rows = read.value.map(({ commit, message, timeMs }, place): GraphPositionRow => {
		const gone = reads.isMissing(commit);
		return {
			cause: positionCause(words, message),
			gone,
			id: String(place),
			now: commit === branch.commit,
			subject: gone ? words.say(messages.positionsGone) : reads.subject(commit),
			time: words.time(timeMs),
		};
	});
	return {
		blocks: [
			{
				chosen: position === null ? null : String(position.place),
				id: 'positions',
				kind: 'positions',
				label: words.say(messages.positionsField),
				onChoose: (id) => change({ chosen: Number(id) }),
				rows,
			},
			{
				...block,
				id: 'name',
				kind: 'text',
				label: words.say(messages.positionsBranchName),
				onChange: (value) => change({ name: value }),
				value: choices.name,
			},
		],
		command: position === null ? null : gitCommand('branch', typed, shortCommit(position.commit)),
		others: elsewhere
			? []
			: [
					{
						disabled: position === null,
						id: 'back',
						label: words.say(messages.positionsBack, { branch: short }),
					},
				],
		primary: { disabled: position === null, label: words.say(messages.positionsSubmit) },
		summary: words.say(messages.positionsSummary, { branch: short }),
		title,
	};
}
