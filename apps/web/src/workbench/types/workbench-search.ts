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

/** Go to Line of the shown overlay's text editor, which a leading `:` hands Search's text to. */
export interface WorkbenchSearchGoToLine {
	/** Whether a text editor shows, whose lines Go to Line goes to. */
	readonly available: () => boolean;
	/** Opens Go to Line with the text typed after the `:`. */
	readonly open: (text: string) => void;
}
