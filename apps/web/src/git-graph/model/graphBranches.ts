import type { GitGraphStash } from '../../file-session';
import type { GraphReference, GraphReferences } from './graphReferences';
import type { GraphBranchOrder } from './graph-view-options';
import type { ReadHistory } from './shown-history';

/** The groups of the branch list, a remote's by its name. */
export type GraphBranchGroup =
	| { readonly kind: 'branches' }
	| { readonly kind: 'remote'; readonly remote: string }
	| { readonly kind: 'stashes' }
	| { readonly kind: 'tags' };

/** A branch or tag in the list; a branch stands for the remote one it follows as well. */
export interface GraphBranchRow {
	readonly current: boolean;
	readonly key: string;
	readonly kind: 'reference';
	readonly reference: GraphReference;
	/** The remote branch it follows. */
	readonly upstream: GraphReference | null;
	/** When it was used last: checked out here, or committed to by anyone. */
	readonly usedMs: number;
}

/** What the list of branches holds. */
export type GraphBranchItem =
	| GraphBranchRow
	| {
			readonly count: number;
			readonly group: GraphBranchGroup;
			readonly items: readonly GraphBranchItem[];
			readonly key: string;
			readonly kind: 'group';
	  }
	/** The commit checked out while no branch is. */
	| { readonly commit: string; readonly key: string; readonly kind: 'head' }
	/** The rest of a group, which it shows once asked. */
	| { readonly count: number; readonly group: string; readonly key: string; readonly kind: 'more' }
	| { readonly key: string; readonly kind: 'stash'; readonly stash: GitGraphStash };

interface GraphBranchesRequest {
	/** Lists only what has this in its name. */
	readonly filter: string;
	readonly history: ReadHistory;
	readonly order: GraphBranchOrder;
	/** The groups shown whole, by key. */
	readonly whole: ReadonlySet<string>;
}

/** How many rows a group shows before the others are asked for. */
const FIRST_ROWS = 12;

function groupKey(group: GraphBranchGroup): string {
	return group.kind === 'remote' ? `remote:${group.remote}` : group.kind;
}

function lastUses({ graph }: ReadHistory): (reference: GraphReference) => number {
	const visits = new Map(graph.visited.map(({ name, timeMs }) => [name, timeMs]));
	return ({ name, timeMs }) => Math.max(timeMs, visits.get(name) ?? 0);
}

/** The local branches that stay on top of the list: the one checked out, and the main one. */
function pinnedOf({ current, main }: GraphReferences): readonly GraphReference[] {
	const [first] = main.filter(({ kind }) => kind === 'branch');
	return [...new Set([current, first ?? null])].filter((reference) => reference !== null);
}

/**
 * The branch list: the branch checked out and the main one first, then the other local branches, what
 * only the remotes have, the tags and the stashes. A remote branch that a local one follows is not
 * listed again.
 */
export function graphBranches({
	filter,
	history,
	order,
	whole,
}: GraphBranchesRequest): readonly GraphBranchItem[] {
	const { graph, references } = history;
	const { all, byName } = references;
	const lastUse = lastUses(history);
	const wanted = filter.trim().toLowerCase();
	const matches = (name: string): boolean => name.toLowerCase().includes(wanted);
	const byUse = (one: GraphReference, other: GraphReference): number =>
		lastUse(other) - lastUse(one);
	const byText = (one: GraphReference, other: GraphReference): number =>
		one.short.localeCompare(other.short, undefined, { numeric: true, sensitivity: 'base' });
	const sorted = (list: readonly GraphReference[]): readonly GraphReference[] =>
		[...list].sort(
			(one, other) => (order === 'latest' ? byUse(one, other) : 0) || byText(one, other),
		);
	const row = (reference: GraphReference): GraphBranchRow => ({
		current: reference === references.current,
		key: reference.name,
		kind: 'reference',
		reference,
		upstream: reference.upstream === null ? null : (byName.get(reference.upstream) ?? null),
		usedMs: lastUse(reference),
	});
	const group = (
		of: GraphBranchGroup,
		rows: readonly GraphBranchItem[],
	): readonly GraphBranchItem[] => {
		if (rows.length === 0) return [];
		const key = groupKey(of);
		// One row more than fits takes the room that saying so would.
		const shown =
			wanted !== '' || whole.has(key) || rows.length <= FIRST_ROWS + 1
				? rows
				: [
						...rows.slice(0, FIRST_ROWS),
						{
							count: rows.length - FIRST_ROWS,
							group: key,
							key: `more:${key}`,
							kind: 'more' as const,
						},
					];
		return [{ count: rows.length, group: of, items: shown, key: `group:${key}`, kind: 'group' }];
	};

	const pinned = pinnedOf(references);
	const locals = all.filter(({ kind }) => kind === 'branch');
	const followed = new Set(locals.map(({ upstream }) => upstream));
	const listed = (list: readonly GraphReference[]): readonly GraphBranchRow[] =>
		sorted(list.filter(({ short }) => matches(short))).map(row);
	const { branch, commit } = graph.head;
	return [
		...(branch === null && commit !== null && wanted === ''
			? [{ commit, key: 'head', kind: 'head' as const }]
			: []),
		...pinned.filter(({ short }) => matches(short)).map(row),
		...group(
			{ kind: 'branches' },
			listed(locals.filter((reference) => !pinned.includes(reference))),
		),
		...graph.remotes.flatMap(({ name: remote }) =>
			group(
				{ kind: 'remote', remote },
				listed(
					all.filter(
						(reference) =>
							reference.kind === 'remote-branch' &&
							reference.remote === remote &&
							!followed.has(reference.name),
					),
				),
			),
		),
		...group({ kind: 'tags' }, listed(all.filter(({ kind }) => kind === 'tag'))),
		...group(
			{ kind: 'stashes' },
			graph.stashes
				.filter(({ message }) => matches(message))
				.map((stash) => ({ key: `stash:${stash.commit}`, kind: 'stash' as const, stash })),
		),
	];
}
