export const WORKBENCH_SEARCH_FILTERS = [
	'all',
	'agents',
	'workspaces',
	'actions',
	'settings',
	'files',
] as const;

export type WorkbenchSearchFilter = (typeof WORKBENCH_SEARCH_FILTERS)[number];

/** What a result is, which names the filter that lists that kind alone; also their fixed order. */
export type WorkbenchSearchKind = Exclude<WorkbenchSearchFilter, 'all'>;
