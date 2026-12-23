import { descendantsOf, distanceBetween, onlyReachedFrom } from '../../graph/graph-queries';
import { NO_ROW, reachedFrom } from '../../graph/graph-rows';
import type { GraphReference } from '../../model/graphReferences';
import type { ReadHistory } from '../../model/shown-history';
import { upstreamOf, type GraphPoint, type NamedPoint } from './graph-points';

/** The commits a branch no longer has once it was changed, and who still has them. */
export interface LeftBehind {
	/** By name, the latest first. */
	readonly commits: readonly string[];
	/** A branch or tag that has all of them, one that people know first; null for none that does. */
	readonly keeper: GraphReference | null;
	/** Those among them that no branch or tag leads to any more. */
	readonly lost: readonly string[];
}

/**
 * The rows of the references that stay, the branch checked out among them even where a long list of
 * references was cut before it. A commit checked out without a branch keeps nothing: what only it
 * leads to is as good as lost with the next switch.
 */
export function rowsOfOthers(history: ReadHistory, gone: ReadonlySet<string>): readonly number[] {
	const { graph, index, references } = history;
	const { branch, commit } = graph.head;
	const rows = references.all
		.filter(({ name }) => !gone.has(name))
		.map((reference) => index.rowOf(reference.commit));
	if (commit !== null && branch !== null && !gone.has(branch)) rows.push(index.rowOf(commit));
	return rows.filter((row) => row !== NO_ROW);
}

/**
 * The references that have a commit and so all it was made on: the main branch, then the one that
 * people look at first, before any other.
 */
export function keepersOf(
	history: ReadHistory,
	row: number,
	first: GraphReference | null,
): readonly GraphReference[] {
	const { graph, index, references } = history;
	const has = descendantsOf(graph.commits, row);
	const { all, current, main } = references;
	return [...new Set([...main, first, current, ...all])]
		.filter((reference) => reference !== null)
		.filter(({ commit }) => has[index.rowOf(commit)] === 1);
}

function keeperOf(
	history: ReadHistory,
	row: number,
	gone: ReadonlySet<string>,
	first: GraphReference | null,
): GraphReference | null {
	return keepersOf(history, row, first).find(({ name }) => !gone.has(name)) ?? null;
}

/** Who still has commits that a branch loses, given by row, the latest one first. */
export function commitsTakenFrom(
	history: ReadHistory,
	branch: GraphReference,
	rows: readonly number[],
): LeftBehind {
	const { graph, index } = history;
	const gone = new Set([branch.name]);
	const kept = reachedFrom(graph.commits, rowsOfOthers(history, gone));
	const [latest] = rows;
	return {
		commits: rows.map((row) => index.nameOf(row)),
		keeper:
			latest === undefined ? null : keeperOf(history, latest, gone, upstreamOf(history, branch)),
		lost: rows.filter((row) => kept[row] === 0).map((row) => index.nameOf(row)),
	};
}

/** What a branch leaves behind as it moves from where it is to another commit. */
export function commitsLeftBehind(
	history: ReadHistory,
	from: NamedPoint,
	to: GraphPoint,
): LeftBehind {
	const { ahead } = distanceBetween(history.graph.commits, from.row, to.row);
	return commitsTakenFrom(history, from.reference, ahead);
}

/** Whose a branch's commits are besides its own. */
export type BranchCommits =
	/** Others have them all: this one does, or several together. */
	| { readonly by: GraphReference | null; readonly kind: 'kept' }
	/** Nothing else leads to these, the latest first. */
	| { readonly commits: readonly string[]; readonly kind: 'only' };

/** What deleting some branches or tags at one commit would lose. */
export function commitsOnlyOn(
	history: ReadHistory,
	point: GraphPoint,
	deleted: readonly GraphReference[],
): BranchCommits {
	const { graph, index } = history;
	const gone = new Set(deleted.map(({ name }) => name));
	const tips = deleted.map(({ commit }) => index.rowOf(commit)).filter((row) => row !== NO_ROW);
	const rows = onlyReachedFrom(graph.commits, tips, rowsOfOthers(history, gone));
	return rows.length === 0
		? { by: keeperOf(history, point.row, gone, null), kind: 'kept' }
		: { commits: rows.map((row) => index.nameOf(row)), kind: 'only' };
}
