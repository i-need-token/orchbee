import type { GitGraphCommits } from '../../../file-session';
import { NO_ROW, reachedFrom } from '../../graph/graph-rows';
import type { GraphReference } from '../../model/graphReferences';
import type { ReadHistory } from '../../model/shown-history';
import { keepersOf, rowsOfOthers } from './commits-left-behind';
import { commonAncestor } from './commonAncestor';
import { deletionNeedsForce } from './deletionNeedsForce';
import { referencePoint, upstreamOf, type NamedPoint } from './graph-points';
import { latestOf, mainLines } from './main-lines';

/** A branch that can be deleted, and how it stands to the ones that finished work goes into. */
export interface CleanableBranch extends NamedPoint {
	/** The one of those that has all of its commits; null for none. */
	readonly mergedInto: GraphReference | null;
	readonly needsForce: boolean;
	/** The closest one of those, and the commit where the two parted; null where they never met. */
	readonly parted: { readonly base: string; readonly from: GraphReference } | null;
}

/** The local branches that no finished work goes into, the latest first. */
function otherBranches(history: ReadHistory): readonly GraphReference[] {
	const lines = new Set(mainLines(history).flat());
	return history.references.all
		.filter((reference) => reference.kind === 'branch' && !lines.has(reference))
		.sort((one, other) => other.timeMs - one.timeMs || one.short.localeCompare(other.short));
}

/** Whether a branch has to stay: it is checked out somewhere, or nothing is known of its commits. */
function isStuck({ index, references }: ReadHistory, reference: GraphReference): boolean {
	return (
		reference === references.current ||
		reference.worktree !== null ||
		index.rowOf(reference.commit) === NO_ROW
	);
}

/** Whether there is any branch to clean up. */
export function hasCleanableBranch(history: ReadHistory): boolean {
	return otherBranches(history).some((reference) => !isStuck(history, reference));
}

/** A commit and what it was made on, down to what is marked, by row; the latest first. */
function rowsDownTo(
	{ parentStarts, parents }: GitGraphCommits,
	tip: number,
	marks: Uint8Array,
): readonly number[] {
	const found = new Set(marks[tip] === 1 ? [] : [tip]);
	// What is added on the way is gone through as well.
	for (const row of found) {
		for (const parent of parents.subarray(parentStarts[row], parentStarts[row + 1])) {
			if (parent !== NO_ROW && marks[parent] !== 1) found.add(parent);
		}
	}
	return [...found].sort((one, other) => one - other);
}

/**
 * The branches of a history that can be deleted at once, and what is lost with any choice of them. It
 * is worked out once, so that each choice costs next to nothing however long the history is.
 */
export class BranchCleanUp {
	/** The latest first. */
	public readonly branches: readonly CleanableBranch[];
	/** Those that have to stay. */
	public readonly stuck: readonly GraphReference[];
	readonly #history: ReadHistory;
	readonly #keepers = new Map<string, readonly GraphReference[]>();
	/** The commits that nothing but such branches leads to, by row, with the names of those. */
	readonly #leads = new Map<number, readonly string[]>();
	/** Which of those commits each branch leads to. */
	readonly #own = new Map<string, readonly number[]>();

	public constructor(history: ReadHistory) {
		this.#history = history;
		const { graph, index } = history;
		const { commits } = graph;
		const others = otherBranches(history);
		this.stuck = others.filter((reference) => isStuck(history, reference));
		const points = others
			.filter((reference) => !isStuck(history, reference))
			.map(({ name }) => referencePoint(history, name))
			.filter((point) => point !== null);

		const names = new Set(points.map(({ reference }) => reference.name));
		const kept = reachedFrom(commits, rowsOfOthers(history, names));
		for (const { reference, row } of points) {
			const own = rowsDownTo(commits, row, kept);
			this.#own.set(reference.name, own);
			for (const each of own) {
				this.#leads.set(each, [...(this.#leads.get(each) ?? []), reference.name]);
			}
		}

		const lines = mainLines(history).map((line) => {
			const reached = line.map((reference) => ({
				reference,
				rows: reachedFrom(commits, [index.rowOf(reference.commit)]),
			}));
			const latest = latestOf(history, line);
			return { latest: reached.find(({ reference }) => reference === latest), reached };
		});
		this.branches = points.map((point) => {
			const { row } = point;
			const into = lines.flatMap(({ reached }) => reached).find(({ rows }) => rows[row] === 1);
			const [closest] = lines
				.flatMap(({ latest }) => (into === undefined && latest !== undefined ? [latest] : []))
				.map(({ reference, rows }) => ({
					ahead: rowsDownTo(commits, row, rows).length,
					from: reference,
				}))
				.sort((one, other) => one.ahead - other.ahead);
			const base =
				closest === undefined
					? NO_ROW
					: commonAncestor(commits, index.rowOf(closest.from.commit), row);
			return {
				...point,
				mergedInto: into?.reference ?? null,
				needsForce: deletionNeedsForce(history, point),
				parted:
					closest === undefined || base === NO_ROW
						? null
						: { base: index.nameOf(base), from: closest.from },
			};
		});
	}

	/** The commits that nothing leads to once a branch is deleted along with these, the latest first. */
	public lostWith(
		{ reference: { name } }: CleanableBranch,
		deleted: ReadonlySet<string>,
	): readonly string[] {
		return (this.#own.get(name) ?? [])
			.filter((row) =>
				(this.#leads.get(row) ?? []).every((lead) => lead === name || deleted.has(lead)),
			)
			.map((row) => this.#history.index.nameOf(row));
	}

	/** One that has all of a branch's commits and is not deleted with it; null for none that does. */
	public keeperOf(
		{ reference, row }: CleanableBranch,
		deleted: ReadonlySet<string>,
	): GraphReference | null {
		let keepers = this.#keepers.get(reference.name);
		if (keepers === undefined) {
			keepers = keepersOf(this.#history, row, upstreamOf(this.#history, reference));
			this.#keepers.set(reference.name, keepers);
		}
		return keepers.find((each) => each !== reference && !deleted.has(each.name)) ?? null;
	}
}
