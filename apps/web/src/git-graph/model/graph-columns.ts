/**
 * A yes or a no for each column beside the message: whether a person left it on, which a device keeps
 * for every repository, or whether it shows, which one left on does only where the list is wide
 * enough for it.
 */
export interface GraphColumns {
	readonly author: boolean;
	readonly commit: boolean;
	readonly date: boolean;
}

/** Every column is on until a person turns one off. */
export const DEFAULT_GRAPH_COLUMNS: GraphColumns = { author: true, commit: true, date: true };
