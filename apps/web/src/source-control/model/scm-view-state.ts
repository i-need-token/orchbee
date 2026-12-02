/** How Changes lists its rows: VS Code's View as List and View as Tree. */
export type ScmViewMode = 'list' | 'tree';

/** The list's order: VS Code's Sort Changes by Name, Path and Status. */
export type ScmViewSortKey = 'name' | 'path' | 'status';

export const SCM_VIEW_MODES = ['list', 'tree'] as const satisfies readonly ScmViewMode[];

export const SCM_VIEW_SORT_KEYS = [
	'name',
	'path',
	'status',
] as const satisfies readonly ScmViewSortKey[];

/** What one Workspace's Changes remembers; VS Code keeps both per workspace. */
export interface ScmViewState {
	readonly mode: ScmViewMode;
	readonly sortKey: ScmViewSortKey;
}

/** A fresh VS Code's `scm.defaultViewMode` and `scm.defaultViewSortKey`. */
export const DEFAULT_SCM_VIEW_STATE: ScmViewState = { mode: 'list', sortKey: 'path' };

/** The repositories' order: VS Code's Sort by Discovery Time, Name and Path. */
export type ScmRepositorySortKey = 'discovery-time' | 'name' | 'path';

/** How many repositories Changes shows: VS Code's Select Single Repository and Multiple Repositories. */
export type ScmRepositorySelectionMode = 'multiple' | 'single';

export const SCM_REPOSITORY_SORT_KEYS = [
	'discovery-time',
	'name',
	'path',
] as const satisfies readonly ScmRepositorySortKey[];

export const SCM_REPOSITORY_SELECTION_MODES = [
	'multiple',
	'single',
] as const satisfies readonly ScmRepositorySelectionMode[];

/** A fresh VS Code's `scm.repositories.selectionMode`, which holds in every Workspace. */
export const DEFAULT_SCM_REPOSITORY_SELECTION_MODE: ScmRepositorySelectionMode = 'multiple';

/** Which of a Workspace's repositories Changes shows, and how the list of them is sorted. */
export interface ScmRepositoriesViewState {
	/** The repositories hidden while Changes shows several; a new one shows. */
	readonly hidden: readonly string[];
	/** The repositories chosen for Changes, as they were chosen, those of another root after. */
	readonly order: readonly string[];
	readonly sortKey: ScmRepositorySortKey;
}

export const DEFAULT_SCM_REPOSITORIES_VIEW_STATE: ScmRepositoriesViewState = {
	hidden: [],
	order: [],
	sortKey: 'discovery-time',
};

/** Every reference, or those with these full names. */
export type ScmGraphFilter = 'all' | readonly string[];

/** What one Workspace's Graph remembers. */
export interface ScmGraphViewState {
	/** What each repository's graph shows, where that is not the current branch with its remote ones. */
	readonly filters: readonly {
		readonly references: ScmGraphFilter;
		readonly repository: string;
	}[];
	/** How it lists a commit's changes. */
	readonly mode: ScmViewMode;
}

export const DEFAULT_SCM_GRAPH_VIEW_STATE: ScmGraphViewState = { filters: [], mode: 'list' };

/** The sections' state, which VS Code's pane view keeps for every Workspace alike. */
export interface ScmSectionsState {
	readonly changesCollapsed: boolean;
	readonly graphCollapsed: boolean;
	/** The Graph's height the person dragged, in CSS pixels; null to share the room evenly. */
	readonly graphSize: number | null;
	readonly repositoriesCollapsed: boolean;
	/** The Repositories list's height the person dragged, in CSS pixels; null to fit its rows. */
	readonly repositoriesSize: number | null;
	/** Whether the Repositories section shows; VS Code hides its Repositories view until it is asked for. */
	readonly repositoriesVisible: boolean;
}

export const DEFAULT_SCM_SECTIONS_STATE: ScmSectionsState = {
	changesCollapsed: false,
	graphCollapsed: false,
	graphSize: null,
	repositoriesCollapsed: false,
	repositoriesSize: null,
	repositoriesVisible: false,
};
