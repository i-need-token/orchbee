/** Which branches the graph shows, with everything they were made from. */
export type GraphScope =
	/** Every branch and tag. */
	| { readonly kind: 'all' }
	/** The branch checked out, whichever that is, and the remote one it follows. */
	| { readonly kind: 'current' }
	/** These branches and tags, by their full names, and the remote ones they follow. */
	| { readonly kind: 'refs'; readonly refs: readonly string[] };

/** How commits follow each other: with each branch in one piece, or by when they were committed. */
export type GraphOrder = 'date' | 'topological';

/** How the list of branches is sorted: by when each was used last, or by name. */
export type GraphBranchOrder = 'latest' | 'name';

/** How a repository's graph is shown, which its device keeps. */
export interface GraphViewOptions {
	readonly branchOrder: GraphBranchOrder;
	/** Whether merges leave out the commits that only they brought in. */
	readonly foldMerges: boolean;
	/** Branches left out while every branch shows, by full name, or a whole remote as `refs/remotes/<name>/`. */
	readonly hidden: readonly string[];
	readonly order: GraphOrder;
	readonly remotes: boolean;
	readonly scope: GraphScope;
	/** Whether the graph leaves out what the main branch has, so that only the branches' own commits show. */
	readonly ownCommits: boolean;
	readonly stashes: boolean;
	readonly tags: boolean;
	/** Whether the uncommitted changes of the repository's other working trees show. */
	readonly worktrees: boolean;
}

/** A list of names with one more, or without it where it is there already. */
function toggled(names: readonly string[], name: string): readonly string[] {
	const others = names.filter((each) => each !== name);
	return others.length === names.length ? [...names, name] : others;
}

/** What shows once one more branch is picked out, or one less; every branch again after the last. */
export function scopeWith(scope: GraphScope, name: string): GraphScope {
	const refs = toggled(scope.kind === 'refs' ? scope.refs : [], name);
	return refs.length === 0 ? { kind: 'all' } : { kind: 'refs', refs };
}

/** What is left out once this branch or remote is as well, or no longer. */
export function hiddenWith(hidden: readonly string[], name: string): readonly string[] {
	return toggled(hidden, name);
}

export const DEFAULT_GRAPH_VIEW_OPTIONS: GraphViewOptions = {
	branchOrder: 'latest',
	foldMerges: false,
	hidden: [],
	order: 'topological',
	ownCommits: false,
	remotes: true,
	scope: { kind: 'all' },
	stashes: true,
	tags: true,
	worktrees: true,
};
