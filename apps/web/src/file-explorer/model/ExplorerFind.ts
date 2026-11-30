import { FILE_SEARCH_DEFAULT_EXCLUDES } from '../../file-search';
import {
	type FileListQuery,
	type FileNamesResult,
	type FilePathRules,
	type FileResult,
	type FileSearchPort,
	filePathKey,
	filePathName,
	filePathParent,
	isFilePathWithin,
} from '../../file-session';
import type {
	VirtualTreeFindMatchType,
	VirtualTreeFindMode,
	VirtualTreeFindProvider,
	VirtualTreeFindResult,
	VirtualTreeModel,
	VirtualTreeRow,
} from '../../virtual-tree';
import type { ExplorerItem } from './explorer-item';
import { explorerFindGlob } from './explorerFindGlob';

/** The files VS Code's Explorer find asks its file search for at most; it bounds no folders. */
const MAXIMUM_FILES = 512;
/** How long a find runs before the Explorer's progress bar shows, as VS Code's waits. */
const PROGRESS_DELAY_MILLISECONDS = 750;

/** What a filtering find shows of the tree. */
export interface ExplorerFound {
	/**
	 * Every item it found and every folder between one and the root, by the key of the folder that
	 * holds it: the placeholders VS Code's Explorer find adds for items in folders never listed.
	 */
	readonly children: ReadonlyMap<string, readonly ExplorerItem[]>;
	/** The keys of the folders that hold found items, outermost first, which expand to show them. */
	readonly folders: readonly string[];
}

/** The tree a filtering find shows its items in. */
export interface ExplorerFindTree {
	/** Whether the tree hides what `.gitignore` files ignore. */
	readonly excludesGitIgnore: boolean;
	/** Begins a filtering find in `model`'s tree while it still shows, unless one runs. */
	startFound(model: VirtualTreeModel<string, ExplorerItem>): void;
	/** Shows the items found in `model`'s tree while it still shows and the find has not ended. */
	showFound(model: VirtualTreeModel<string, ExplorerItem>, found: ExplorerFound): Promise<void>;
	/** Ends the find: takes the items found away again and restores the view from before it. */
	endFound(model: VirtualTreeModel<string, ExplorerItem>): Promise<void>;
}

interface ExplorerFindOptions {
	readonly model: VirtualTreeModel<string, ExplorerItem>;
	readonly root: string;
	readonly rules: FilePathRules;
	readonly search: FileSearchPort;
	readonly tree: ExplorerFindTree;
	/** The localized warning that the matches are a subset. */
	readonly warning: () => string;
}

/** The files and folders one pattern found, by key, with their paths. */
interface Found {
	readonly directories: ReadonlyMap<string, string>;
	readonly files: ReadonlyMap<string, string>;
	readonly limited: boolean;
}

/** What the rows show of the latest find. */
type Shown =
	| { readonly kind: 'none' }
	/** The matches, and how many lie below each folder, which its badge counts. */
	| {
			readonly counts: ReadonlyMap<string, number>;
			readonly kind: 'highlight';
			readonly matches: ReadonlySet<string>;
	  }
	/** The matches and every folder above one, which alone show. */
	| { readonly kind: 'filter'; readonly marked: ReadonlySet<string> };

const NONE: Shown = { kind: 'none' };

/** Whether a row shows an item of `keys`: its own, or one a compact row joins. */
function holdsAny(row: VirtualTreeRow<string, ExplorerItem>, keys: ReadonlySet<string>): boolean {
	return row.segments.some((segment) => keys.has(segment.key));
}

function placeholder(path: string, name: string, directory: boolean): ExplorerItem {
	return {
		directory,
		entry: {
			ignored: false,
			mtimeMs: 0,
			name,
			readonly: false,
			size: 0,
			symlink: false,
			type: directory ? 'directory' : 'file',
			unrepresentable: false,
		},
		excluded: false,
		name,
		path,
	};
}

/**
 * VS Code's Explorer find provider over one root's tree: it finds files and folders in the whole
 * root, loaded or not, with the backend's file lists, as VS Code's finds them with its file search.
 * A pattern is a glob of one name in either case, `*a*b*` while matching fuzzily and `*ab*` while
 * matching contiguously. VS Code searches twice, for at most 512 files whose names match and for the
 * files below folders whose names match, which find those folders; here one list answers both, so
 * one rg walks the root and the Workspace's other list, Quick Open's, stays. Like VS Code's, the
 * list leaves out the default `files.exclude` and `search.exclude`, and reads ignore files only
 * while the Explorer hides what `.gitignore` files ignore. It serves one pattern and closes once it
 * answers or the pattern goes, which stops its rg. The progress bar shows once a find runs 750 ms,
 * and a find that reached the limit says that its matches are a subset.
 *
 * Highlighting, a folder with matches below it counts them in a badge, and keys that move focus land
 * on matches and on collapsed folders that hold some. Filtering, which begins as the find starts to
 * look, only the matches and the folders above them show: the tree adds placeholders for those in
 * folders never listed and expands the folders, and the view from before the filtering comes back
 * once it ends.
 */
export class ExplorerFind implements VirtualTreeFindProvider<string, ExplorerItem> {
	readonly #listeners = new Set<() => void>();
	readonly #model: VirtualTreeModel<string, ExplorerItem>;
	readonly #root: string;
	readonly #rootKey: string;
	readonly #rules: FilePathRules;
	readonly #search: FileSearchPort;
	readonly #tree: ExplorerFindTree;
	readonly #warning: () => string;
	#disposed = false;
	#progress = false;
	#progressTimer: ReturnType<typeof setTimeout> | null = null;
	#shown: Shown = NONE;

	constructor(options: ExplorerFindOptions) {
		this.#model = options.model;
		this.#root = options.root;
		this.#rootKey = filePathKey(options.root, options.rules);
		this.#rules = options.rules;
		this.#search = options.search;
		this.#tree = options.tree;
		this.#warning = options.warning;
	}

	/** Whether a find has run long enough for the Explorer's progress bar to show. */
	get progress(): boolean {
		return this.#progress;
	}

	/** Hears every change of `progress` and of what the rows show; bound, for `useSyncExternalStore`. */
	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** How many matches lie below a folder while highlighting, which its badge shows; else 0. */
	matchesBelow(key: string): number {
		const shown = this.#shown;
		return shown.kind === 'highlight' ? (shown.counts.get(key) ?? 0) : 0;
	}

	async find(
		pattern: string,
		options: { readonly matchType: VirtualTreeFindMatchType; readonly mode: VirtualTreeFindMode },
		signal: AbortSignal,
	): Promise<VirtualTreeFindResult<string, ExplorerItem> | undefined> {
		this.#setBusy(true);
		try {
			// As VS Code's, highlighting first ends a filtering find, whose placeholders go, and filtering
			// first takes the highlights away.
			if (options.mode === 'highlight') {
				await this.#tree.endFound(this.#model);
			} else {
				if (this.#shown.kind === 'highlight') this.#show(NONE);
				this.#tree.startFound(this.#model);
			}
			const found = await this.#find(pattern, options.matchType, signal);
			if (found === null || signal.aborted || this.#disposed) return undefined;
			const matchCount = found.files.size + found.directories.size;
			const warning = found.limited ? this.#warning() : undefined;
			if (options.mode === 'filter') {
				const marked = await this.#filter(found);
				return { isMatch: (row) => holdsAny(row, marked), matchCount, warning };
			}
			const { counts, matches } = this.#highlight(found);
			return {
				isMatch: (row) =>
					holdsAny(row, matches) || ((counts.get(row.key) ?? 0) > 0 && row.collapsed),
				matchCount,
				warning,
			};
		} finally {
			this.#setBusy(false);
		}
	}

	/**
	 * While filtering, a row shows when one of its items is a match or above one, as do the rows of
	 * new items' names, which name nothing.
	 */
	isVisible(row: VirtualTreeRow<string, ExplorerItem>): boolean {
		const shown = this.#shown;
		return shown.kind !== 'filter' || holdsAny(row, shown.marked) || row.element.name === '';
	}

	/**
	 * Ends the session; the tree ends a filtering find whichever provider showed it, whose marks hide
	 * the other rows until the view from before it is back.
	 */
	async endSession(): Promise<void> {
		await this.#tree.endFound(this.#model);
		this.#show(NONE);
	}

	/** Stops the progress timer and drops what it shows, as when its tree goes. */
	dispose(): void {
		this.#disposed = true;
		if (this.#progressTimer !== null) clearTimeout(this.#progressTimer);
		this.#progressTimer = null;
		this.#listeners.clear();
		this.#shown = NONE;
	}

	/**
	 * VS Code's `searchInWorkspace`: the files whose names match and the folders whose names match
	 * above the files listed; null when the list failed or the find was dropped.
	 */
	async #find(
		pattern: string,
		matchType: VirtualTreeFindMatchType,
		signal: AbortSignal,
	): Promise<Found | null> {
		const glob = explorerFindGlob(pattern, matchType);
		const list = this.#search.list(this.#query());
		let named: readonly [FileResult<FileNamesResult>, FileResult<FileNamesResult>];
		try {
			named = await Promise.all([
				list.named('file', glob, MAXIMUM_FILES, signal),
				list.named('directory', glob, Number.POSITIVE_INFINITY, signal),
			]);
		} finally {
			// A list serves one pattern; closing it stops its rg, which a dropped look leaves running.
			list.close();
		}
		const [files, directories] = named;
		if (files.kind === 'error' || directories.kind === 'error') return null;
		return {
			directories: this.#keyed(directories.value.paths),
			files: this.#keyed(files.value.paths),
			limited: [files.value, directories.value].some((found) => found.limitHit || found.truncated),
		};
	}

	/** The paths below the root by their keys. */
	#keyed(paths: readonly string[]): ReadonlyMap<string, string> {
		return new Map(
			paths
				.filter((path) => this.#below(path))
				.map((path) => [filePathKey(path, this.#rules), path]),
		);
	}

	/** The highlighted matches, and how many lie below each folder above them. */
	#highlight(found: Found): {
		readonly counts: ReadonlyMap<string, number>;
		readonly matches: ReadonlySet<string>;
	} {
		const rules = this.#rules;
		const matches = new Set<string>();
		const counts = new Map<string, number>();
		for (const path of [...found.files.values(), ...found.directories.values()]) {
			matches.add(filePathKey(path, rules));
			for (
				let folder = filePathParent(path, rules);
				folder !== null;
				folder = filePathParent(folder, rules)
			) {
				const key = filePathKey(folder, rules);
				if (key === this.#rootKey) break;
				counts.set(key, (counts.get(key) ?? 0) + 1);
			}
		}
		const shown: Shown = { counts, kind: 'highlight', matches };
		this.#show(shown);
		return shown;
	}

	/** Marks the matches and the folders above them, and has the tree show them. */
	async #filter(found: Found): Promise<ReadonlySet<string>> {
		const rules = this.#rules;
		const marked = new Set<string>();
		const children = new Map<string, ExplorerItem[]>();
		const mark = (path: string, directory: boolean): void => {
			let item = path;
			let folder = directory;
			for (let key = filePathKey(item, rules); key !== this.#rootKey && !marked.has(key);) {
				const parent = filePathParent(item, rules);
				if (parent === null) return;
				marked.add(key);
				const parentKey = filePathKey(parent, rules);
				const items = children.get(parentKey) ?? [];
				items.push(placeholder(item, filePathName(item, rules), folder));
				children.set(parentKey, items);
				item = parent;
				key = parentKey;
				folder = true;
			}
		};
		for (const path of found.files.values()) mark(path, false);
		for (const path of found.directories.values()) mark(path, true);
		// A parent's key is shorter than its children's.
		const folders = [...children.keys()]
			.filter((key) => key !== this.#rootKey)
			.sort((one, other) => one.length - other.length);
		this.#show({ kind: 'filter', marked });
		await this.#tree.showFound(this.#model, { children, folders });
		return marked;
	}

	#query(): FileListQuery {
		return {
			excludes: FILE_SEARCH_DEFAULT_EXCLUDES,
			folders: [this.#root],
			followSymlinks: true,
			includes: [],
			useIgnoreFiles: this.#tree.excludesGitIgnore,
			useParentIgnoreFiles: false,
		};
	}

	#below(path: string): boolean {
		return (
			filePathKey(path, this.#rules) !== this.#rootKey &&
			isFilePathWithin(path, this.#root, this.#rules)
		);
	}

	#setBusy(busy: boolean): void {
		if (this.#disposed) return;
		if (busy) {
			this.#progressTimer ??= setTimeout(() => {
				this.#progressTimer = null;
				this.#setProgress(true);
			}, PROGRESS_DELAY_MILLISECONDS);
			return;
		}
		if (this.#progressTimer !== null) clearTimeout(this.#progressTimer);
		this.#progressTimer = null;
		this.#setProgress(false);
	}

	#setProgress(progress: boolean): void {
		if (this.#progress === progress) return;
		this.#progress = progress;
		this.#notify();
	}

	#show(shown: Shown): void {
		if (this.#disposed) return;
		this.#shown = shown;
		this.#notify();
	}

	#notify(): void {
		for (const listener of this.#listeners) listener();
	}
}
