import type { GitGraph, GitGraphStash, GitWorktree } from '../../file-session';
import { BranchDistances } from '../graph/BranchDistances';
import { CommitIndex } from '../graph/CommitIndex';
import { layGraph, type GraphLayout } from '../graph/graph-layout';
import { extraShown, graphRows, NO_ROW, UNCOMMITTED, type GraphRows } from '../graph/graph-rows';
import { orderCommits } from '../graph/orderCommits';
import { graphReferences, type GraphReference, type GraphReferences } from './graphReferences';
import type { GraphOrder, GraphViewOptions } from './graph-view-options';

/** How many branches keep their lines whole before those of the others. */
const FOLLOWED_BRANCHES = 24;

/** A repository's history as it was read, with what is found in it by name. */
export interface ReadHistory {
	readonly distances: BranchDistances;
	/** What was read, its commits sorted. */
	readonly graph: GitGraph;
	readonly index: CommitIndex;
	readonly references: GraphReferences;
}

/** A row beside the history, above the commit it is on. */
export type GraphExtra =
	| { readonly kind: 'stash'; readonly stash: GitGraphStash }
	/** The uncommitted changes of another working tree. */
	| { readonly kind: 'worktree'; readonly worktree: GitWorktree };

/** The part of a history that shows, laid out. */
export interface ShownHistory extends ReadHistory {
	/** The rows beside the history, by the numbers the rows show them by. */
	readonly extras: readonly GraphExtra[];
	readonly layout: GraphLayout;
	readonly rows: GraphRows;
}

/**
 * A shown history as components get it. None of its parts is a property of its own: React's development
 * build writes down what changed in those a component gets, which for each number of a long history
 * takes seconds.
 */
class LaidHistory implements ShownHistory {
	readonly #parts: ShownHistory;

	public constructor(parts: ShownHistory) {
		this.#parts = parts;
	}

	public get distances(): BranchDistances {
		return this.#parts.distances;
	}

	public get extras(): readonly GraphExtra[] {
		return this.#parts.extras;
	}

	public get graph(): GitGraph {
		return this.#parts.graph;
	}

	public get index(): CommitIndex {
		return this.#parts.index;
	}

	public get layout(): GraphLayout {
		return this.#parts.layout;
	}

	public get references(): GraphReferences {
		return this.#parts.references;
	}

	public get rows(): GraphRows {
		return this.#parts.rows;
	}
}

interface ShownHistoryRequest {
	/** The merges, by row of the walk, that do the other thing than `foldMerges` says. */
	readonly foldingExcept: ReadonlySet<number>;
	readonly history: ReadHistory;
	/** How many lines may run side by side. */
	readonly lanes: number;
	/** What alone shows, joined past what is between; null for no such choice. */
	readonly only: {
		/** By row of the walk. */
		readonly commits: readonly number[];
		/** By their commits. */
		readonly stashes: ReadonlySet<string>;
	} | null;
	readonly options: GraphViewOptions;
	/** Whether the working tree has changes, which get a row. */
	readonly uncommitted: boolean;
	/** The repository's other working trees. */
	readonly worktrees: readonly GitWorktree[];
}

/** Sorts what was read and finds what is in it by name. */
export function readHistory(read: GitGraph, order: GraphOrder): ReadHistory {
	const graph = { ...read, commits: orderCommits(read.commits, order, read.head.commit) };
	const index = new CommitIndex(graph.commits);
	return {
		distances: new BranchDistances(graph.commits, index),
		graph,
		index,
		references: graphReferences(graph),
	};
}

/** The rows beside the history that the options ask for: stashes, and other working trees' changes. */
function extrasOf(
	{ stashes }: GitGraph,
	worktrees: readonly GitWorktree[],
	options: GraphViewOptions,
): readonly GraphExtra[] {
	const changed = worktrees.filter(
		({ changes, commit }) =>
			commit !== null &&
			changes !== null &&
			changes.index + changes.merge + changes.untracked + changes.workingTree > 0,
	);
	return [
		...(options.stashes ? stashes.map((stash) => ({ kind: 'stash' as const, stash })) : []),
		...(options.worktrees
			? changed.map((worktree) => ({ kind: 'worktree' as const, worktree }))
			: []),
	];
}

/** Whether the options leave a branch or tag out while every one shows. */
function isReferenceHidden(
	{ kind, name, remote }: GraphReference,
	{ hidden, remotes, tags }: GraphViewOptions,
): boolean {
	if (kind === 'tag' && !tags) return true;
	if (kind === 'remote-branch' && (!remotes || hidden.includes(remoteFolder(remote ?? '')))) {
		return true;
	}
	return hidden.includes(name);
}

/** The name that stands for all branches of a remote where branches are left out. */
export function remoteFolder(remote: string): string {
	return `refs/remotes/${remote}/`;
}

/** The references whose history shows; null for everything the walk holds. */
export function shownReferences(
	{ current, all, byName }: GraphReferences,
	options: GraphViewOptions,
): readonly GraphReference[] | null {
	const { hidden, remotes, scope, tags } = options;
	switch (scope.kind) {
		case 'all':
			return hidden.length === 0 && remotes && tags
				? null
				: all.filter((reference) => !isReferenceHidden(reference, options));
		case 'current': {
			if (current === null) return [];
			const upstream = current.upstream === null ? undefined : byName.get(current.upstream);
			return upstream === undefined ? [current] : [current, upstream];
		}
		case 'refs': {
			const chosen = scope.refs.flatMap((name) => {
				const reference = byName.get(name);
				return [reference, byName.get(reference?.upstream ?? '')];
			});
			return chosen.filter((found) => found !== undefined);
		}
	}
}

/** A number that stays the same for a name. */
function hashOf(name: string): number {
	let hash = 0;
	for (let at = 0; at < name.length; at += 1) hash = (hash * 31 + name.charCodeAt(at)) >>> 0;
	return hash;
}

/** Chooses the rows of a history that show and lays them out. */
export function showHistory({
	foldingExcept,
	history,
	lanes,
	only,
	options,
	uncommitted,
	worktrees,
}: ShownHistoryRequest): ShownHistory {
	const { graph, index, references } = history;
	const { commits, head } = graph;
	const headRow = head.commit === null ? NO_ROW : index.rowOf(head.commit);
	const shown = shownReferences(references, options);
	const rowOf = ({ commit }: Pick<GraphReference, 'commit'>): number => index.rowOf(commit);
	const includesHead = options.scope.kind !== 'refs';
	const tips = shown === null ? null : [...shown.map(rowOf), ...(includesHead ? [headRow] : [])];
	const mainRows = references.main.map(rowOf);
	const extras = extrasOf(graph, worktrees, options).filter(
		(extra) => only === null || (extra.kind === 'stash' && only.stashes.has(extra.stash.commit)),
	);
	const rows = graphRows({
		commits,
		extraBases: extras.map((extra) =>
			index.rowOf(extra.kind === 'stash' ? extra.stash.base : (extra.worktree.commit ?? '')),
		),
		folding: { all: options.foldMerges, except: foldingExcept },
		only: only?.commits ?? null,
		tips,
		uncommittedOn: only === null && uncommitted && headRow !== NO_ROW ? headRow : null,
		without: options.ownCommits ? mainRows : [],
	});
	const shownRow = (commit: number): number =>
		commit === NO_ROW ? NO_ROW : (rows.rowOfCommit[commit] ?? NO_ROW);
	// The main branch's line starts from whichever of its two ends is further on.
	const trunk = mainRows
		.map(shownRow)
		.filter((row) => row !== NO_ROW)
		.sort((one, other) => one - other)[0];
	const { current } = references;
	const upstream =
		typeof current?.upstream !== 'string' ? undefined : references.byName.get(current.upstream);
	const branches = references.all
		.filter(({ kind }) => kind === 'branch')
		.sort((one, other) => other.timeMs - one.timeMs)
		.slice(0, FOLLOWED_BRANCHES);
	const colorKey = (row: number): number => {
		const what = rows.shows[row] ?? UNCOMMITTED;
		if (what < 0) return extraShown(what) ?? 0;
		const label = references.labels.get(index.nameOf(what))?.[0];
		if (label !== undefined && label.reference.kind !== 'tag') return hashOf(label.reference.local);
		return commits.names[what * commits.nameLength] ?? 0;
	};
	const layout = layGraph({
		apart: (row) => extraShown(rows.shows[row] ?? 0) !== null,
		colorKey,
		current: shownRow(headRow),
		lanes,
		rows,
		tips: branches.map((reference) => shownRow(rowOf(reference))),
		trunk: trunk ?? NO_ROW,
		uncommitted: rows.uncommitted,
		upstream: upstream === undefined ? NO_ROW : shownRow(rowOf(upstream)),
	});
	return new LaidHistory({ ...history, extras, layout, rows });
}
