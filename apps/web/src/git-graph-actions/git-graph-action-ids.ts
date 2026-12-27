import type { ActionSignature } from '@orchbee/actions';

/**
 * The Git graph's Actions. The Workbench registers them, and Source Control offers them too, so the
 * ids live apart from the graph, whose code loads once a graph shows.
 */
export const GIT_GRAPH_ACTION_IDS = {
	open: 'git-graph.graph.open',
} as const;

/** What a graph shows as it opens, instead of what it was left at. */
export type GitGraphAim =
	/** A commit, by its full name, which it goes to. */
	| { readonly commit: string; readonly kind: 'commit' }
	/** Only the commits that changed a file or folder, by its path in the repository, with slashes. */
	| { readonly kind: 'path'; readonly path: string };

/** The files that show a repository. */
export interface GitGraphFiles {
	/** The terminal whose files they are; null for the Workspace's own. */
	readonly terminal: string | null;
	readonly workspaceId: string;
}

/** A row of Tabs whose menu asks for the graph of the files the File Bar shows. */
export interface GitGraphRow {
	/** The Area of Tabs the row is of, as the Workbench names it. */
	readonly area: string;
}

/**
 * The repository whose graph opens, by its top folder, with the commit to go to in it; a file or
 * folder by its full path, whose repository's graph shows its history alone; the files alone, as a
 * door that stands for a Workspace names them, whose repository is the one that holds the folder
 * they start at; a row of Tabs, for the files the File Bar shows, at whose end the graph then stands
 * as a new Tab; or undefined for the files the File Bar shows. Where the files alone do not tell
 * which repository is meant, it is the one their Workspace showed last, and the person is asked only
 * without one.
 */
export type OpenGitGraphInput =
	| (GitGraphFiles & { readonly commit?: string | undefined; readonly repository: string })
	| (GitGraphFiles & { readonly path: string })
	| GitGraphFiles
	| GitGraphRow
	| undefined;

export interface GitGraphActionCatalog {
	readonly [GIT_GRAPH_ACTION_IDS.open]: ActionSignature<OpenGitGraphInput>;
}
