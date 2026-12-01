import type { GitCommitChange, GitLogCommit } from '../../file-session';
import type { VirtualTreeSource } from '../../virtual-tree';
import { scmFolders, scmNameOf, type ScmFolderEntries } from '../model/scm-folders';
import { comparePaths } from '../model/scm-tree';
import type { ScmViewMode } from '../model/scm-view-state';
import type { ScmGraphLane, ScmGraphRow } from './scm-graph-lanes';
import type { ScmGraphDecoration } from './scm-graph-references';

/** The commits whose difference a row of the graph lists as its changes. */
interface ScmGraphComparison {
	/** The earlier one; null for everything the later one holds. */
	readonly from: string | null;
	readonly to: string;
}

/** A commit of the graph, or the node of the incoming or outgoing changes. */
export interface ScmGraphEntry {
	/** The commit; null for a node. */
	readonly commit: GitLogCommit | null;
	readonly comparison: ScmGraphComparison;
	/** The branches a node's changes are between, by name; null for a commit. */
	readonly names: { readonly from: string; readonly to: string } | null;
	readonly repository: string;
	readonly row: ScmGraphRow<ScmGraphDecoration>;
}

/** A row of the graph, or the tree's input. */
export type ScmGraphItem =
	| { readonly kind: 'graph' }
	| { readonly entry: ScmGraphEntry; readonly kind: 'entry' }
	| {
			readonly children: readonly ScmGraphItem[];
			readonly entry: ScmGraphEntry;
			readonly kind: 'folder';
			/** The folders a compact row stands for, outermost first; one name without compaction. */
			readonly names: readonly string[];
			/** The innermost folder's path. */
			readonly path: string;
	  }
	| {
			readonly change: GitCommitChange;
			readonly entry: ScmGraphEntry;
			readonly kind: 'change';
			readonly name: string;
	  }
	/** What loads the next commits, below the lanes that lead to them. */
	| { readonly kind: 'more'; readonly lanes: readonly ScmGraphLane[]; readonly repository: string };

interface ScmGraphTreeOptions {
	/** VS Code's `compareFileNames` for the locale: numeric, ignoring case and accents. */
	readonly compareNames: (one: string, other: string) => number;
	readonly mode: ScmViewMode;
	/** The Worker's separator. */
	readonly separator: '/' | '\\';
}

interface ScmGraphSource {
	/** An entry's changes, at hand once they were read. */
	readonly changes: (
		entry: ScmGraphEntry,
		signal: AbortSignal,
	) => readonly GitCommitChange[] | Promise<readonly GitCommitChange[]>;
	readonly options: () => ScmGraphTreeOptions;
	/** The entries with the row that loads more, as the graph shows them now. */
	readonly rows: () => readonly ScmGraphItem[];
}

/** The tree's input, whose children are the top-level rows. */
export const SCM_GRAPH_INPUT: ScmGraphItem = { kind: 'graph' };

/** What an entry is known by: its parents too, since other ones lay out another graph. */
export function scmGraphEntryKey({ repository, row }: ScmGraphEntry): string {
	return `entry\0${repository}\0${row.id}\0${row.parents.join(',')}`;
}

function itemKey(item: ScmGraphItem): string {
	switch (item.kind) {
		case 'graph':
			return 'graph';
		case 'entry':
			return scmGraphEntryKey(item.entry);
		case 'folder':
			return `folder\0${item.path}\0${scmGraphEntryKey(item.entry)}`;
		case 'change':
			return `change\0${item.change.path}\0${scmGraphEntryKey(item.entry)}`;
		case 'more':
			return `more\0${item.repository}`;
	}
}

/** A folder's rows: its folders, then its files. */
function folderItems(
	{ files, folders }: ScmFolderEntries<GitCommitChange>,
	entry: ScmGraphEntry,
): ScmGraphItem[] {
	return [
		...folders.map(
			(folder): ScmGraphItem => ({
				children: folderItems(folder, entry),
				entry,
				kind: 'folder',
				names: folder.names,
				path: folder.path,
			}),
		),
		...files.map(({ file, name }): ScmGraphItem => ({ change: file, entry, kind: 'change', name })),
	];
}

/** An entry's changes as VS Code's graph lists them: sorted by path, or in compact folders. */
function changeItems(
	entry: ScmGraphEntry,
	changes: readonly GitCommitChange[],
	{ compareNames, mode, separator }: ScmGraphTreeOptions,
): ScmGraphItem[] {
	if (mode === 'tree') {
		const pathOf = ({ path }: GitCommitChange): string => path;
		return folderItems(
			scmFolders(entry.repository, changes, { compareNames, pathOf, separator }),
			entry,
		);
	}
	return [...changes]
		.sort((one, other) => comparePaths(one.path, other.path, separator, compareNames))
		.map((change) => ({
			change,
			entry,
			kind: 'change',
			name: scmNameOf(change.path, separator),
		}));
}

/** The graph's source: its entries, and under each the files it changed, read when it expands. */
export function scmGraphSource({
	changes,
	options,
	rows,
}: ScmGraphSource): VirtualTreeSource<string, ScmGraphItem> {
	return {
		children: (item, signal) => {
			switch (item.kind) {
				case 'graph':
					return rows();
				case 'entry': {
					const { entry } = item;
					const listed = changes(entry, signal);
					return 'then' in listed
						? listed.then((read) => changeItems(entry, read, options()))
						: changeItems(entry, listed, options());
				}
				case 'folder':
					return item.children;
				case 'change':
				case 'more':
					return [];
			}
		},
		hasChildren: ({ kind }) => kind !== 'change' && kind !== 'more',
		key: itemKey,
	};
}
