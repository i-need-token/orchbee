import type { OrchbeeLocale } from '@orchbee/i18n';

import {
	type FileChange,
	type FileError,
	type FilePathRules,
	type FileRoot,
	type FileRootEvent,
	type FileWorkspaceSession,
	filePathChild,
	filePathKey,
	filePathName,
	filePathParent,
	isExcludedByDefault,
	isFilePathWithin,
} from '../../file-session';
import { VirtualTreeModel } from '../../virtual-tree';
import { EXPLORER_ROW_HEIGHT } from '../constants/explorer-row-height';
import type { ExplorerFindTree, ExplorerFound } from './ExplorerFind';
import { ExplorerListError } from './ExplorerListError';
import { ExplorerListings } from './ExplorerListings';
import { ExplorerTreeSource } from './ExplorerTreeSource';
import type { ExplorerViewMemory } from './ExplorerViewMemory';
import type { ExplorerItem } from './explorer-item';

/** What the Explorer shows for its Workspace's root. */
export type ExplorerTreeState =
	/** The root stream has not described the root yet. */
	| { readonly kind: 'loading' }
	/** The Workspace has no current directory. */
	| { readonly kind: 'none' }
	/** A root's tree is loading with no other tree to show meanwhile, so its title shows alone. */
	| { readonly kind: 'opening'; readonly name: string; readonly root: string }
	| {
			readonly kind: 'tree';
			readonly model: VirtualTreeModel<string, ExplorerItem>;
			/** What VS Code titles the root: its folder's name, or the whole path of a volume root. */
			readonly name: string;
			readonly root: string;
			readonly rules: FilePathRules;
	  }
	/**
	 * The root is gone or could not be listed; VS Code shows the error row "Unable to resolve
	 * workspace folder", and the tree comes back once the root does. A root that is gone has no error.
	 */
	| {
			readonly error: FileError | null;
			readonly kind: 'unresolved';
			readonly name: string;
			readonly root: string;
	  };

/** A reveal of a file. */
interface ExplorerReveal {
	/** Whether it follows the overlay's active tab, which leaves a row that is selected already. */
	readonly automatic: boolean;
	readonly path: string;
	/** Calls the reveal off; null for one that only the next reveal ends. */
	readonly signal: AbortSignal | null;
}

interface ExplorerTreeOptions {
	/** Whether to hide what `.gitignore` files ignore; without it they hide nothing. */
	readonly excludesGitIgnore?: boolean | undefined;
	readonly locale: OrchbeeLocale;
	/** What the Workspace's Explorer keeps across root moves and file sessions. */
	readonly memory: ExplorerViewMemory;
	/** Reports a folder below the root that could not be listed, by name, as VS Code notifies one. */
	readonly reportUnreadable: (name: string, error: FileError) => void;
	readonly session: FileWorkspaceSession;
}

type ExplorerTreeViewState = ReturnType<VirtualTreeModel<string, ExplorerItem>['viewState']>;

/** One root's tree and the source that reads its folders. */
interface RootTree {
	/** The root's comparison key, as its rows' keys are their paths'. */
	readonly key: string;
	readonly model: VirtualTreeModel<string, ExplorerItem>;
	/** After `cd ..`, the replaced root, whose row takes the place the replaced tree's top had. */
	readonly previousRoot: string | null;
	readonly root: string;
	readonly rules: FilePathRules;
	readonly source: ExplorerTreeSource;
	/**
	 * The view from before a filtering find began, which comes back when it ends; null while none
	 * runs and none's end restores it.
	 */
	filtered: ExplorerTreeViewState | null;
	/** A filtering find began and has not ended. */
	finding: boolean;
	/**
	 * The key of the overlay's file last revealed here, which is not again as the Explorer comes back
	 * to show: the person finds the tree where they left it.
	 */
	revealed: string | null;
	/** Stops following the model, once the tree shows. */
	unsubscribe: (() => void) | null;
}

/** How long changes gather before the folders they touch are listed again, as in VS Code. */
const CHANGE_DELAY_MILLISECONDS = 500;
/**
 * How long a listing runs before VS Code's progress bar shows; it waits longer while the window
 * restores, which the Explorer's first root stands for here until it settles.
 */
const PROGRESS_DELAY_MILLISECONDS = 800;
const RESTORE_PROGRESS_DELAY_MILLISECONDS = 1500;
/** About what an entry listed takes of the window's memory, with its row. */
const ENTRY_BYTES = 600;
const LOADING: ExplorerTreeState = { kind: 'loading' };
const NONE: ExplorerTreeState = { kind: 'none' };
const RESOLVED: Promise<void> = Promise.resolve();
/**
 * The folder names of VS Code's default `explorer.autoRevealExclude`, whose globs match them at any
 * depth: the active file is not revealed at or below a folder of these names.
 */
const AUTO_REVEAL_EXCLUDED: ReadonlySet<string> = new Set(['bower_components', 'node_modules']);
const GIT_IGNORE_NAME = '.gitignore';
/** What the row for a new item's name is named in its path, which no entry's name can hold. */
const NEW_ITEM_NAME = '\u0000';

function rootName(root: string, rules: FilePathRules): string {
	return filePathName(root, rules) || root;
}

function openingTree(root: string, rules: FilePathRules): ExplorerTreeState {
	return { kind: 'opening', name: rootName(root, rules), root };
}

function shownTree(tree: RootTree): ExplorerTreeState {
	return {
		kind: 'tree',
		model: tree.model,
		name: rootName(tree.root, tree.rules),
		root: tree.root,
		rules: tree.rules,
	};
}

function unresolvedTree(tree: RootTree, error: FileError): ExplorerTreeState {
	return { error, kind: 'unresolved', name: rootName(tree.root, tree.rules), root: tree.root };
}

/** A tree's view as the person left it: before a filtering find expanded what it found. */
function viewOf(tree: RootTree): ExplorerTreeViewState {
	return tree.filtered ?? tree.model.viewState();
}

/** Why a tree's root could not be listed: a folder below it that fails shows empty instead. */
function rootFailure(error: unknown): FileError {
	return error instanceof ExplorerListError ? error.error : { code: 'failed' };
}

/** A folder's refresh lists its expanded folders again too, so only the outermost ones refresh. */
function outermost(keys: readonly string[], rules: FilePathRules): readonly string[] {
	return keys.filter(
		(key) => !keys.some((other) => other !== key && isFilePathWithin(key, other, rules)),
	);
}

/** The folders between a root and a path below it, outermost first. */
function foldersBetween(root: string, path: string, rules: FilePathRules): readonly string[] {
	const rootKey = filePathKey(root, rules);
	const folders: string[] = [];
	for (
		let folder = filePathParent(path, rules);
		folder !== null && filePathKey(folder, rules) !== rootKey;
		folder = filePathParent(folder, rules)
	) {
		folders.push(folder);
	}
	return folders.reverse();
}

/** Whether a path lies below a root, which alone gives it a row. */
function isBelow(root: string, path: string, rules: FilePathRules): boolean {
	return (
		filePathKey(path, rules) !== filePathKey(root, rules) && isFilePathWithin(path, root, rules)
	);
}

/**
 * The entries hidden on the way from a root to a path below it, with the folder that lists each,
 * outermost first: by name where `files.exclude` hides them, and as `listings` keep them where
 * ignore files do.
 */
function excludedOnWay(
	root: string,
	path: string,
	listings: ExplorerListings,
	rules: FilePathRules,
): readonly { readonly entry: string; readonly folder: string }[] {
	if (!isBelow(root, path, rules)) return [];
	const folders = foldersBetween(root, path, rules);
	const entries = [...folders, path];
	return [root, ...folders].flatMap((folder, index) => {
		const entry = entries[index];
		if (entry === undefined) return [];
		const key = filePathKey(entry, rules);
		const hidden = listings.excluded(filePathKey(folder, rules));
		return isExcludedByDefault(filePathName(entry, rules)) ||
			hidden.some((item) => filePathKey(item.path, rules) === key)
			? [{ entry, folder }]
			: [];
	});
}

/**
 * The Explorer's tree over one Workspace's file session. It follows the root stream: a new root
 * gets a new tree, which replaces the shown one once it has loaded, so the view never flashes empty.
 * Folder listings outlive roots, so a root moved up or down draws what was already listed at once
 * and lists again only what the Server stopped watching; the Workspace's memory carries expansion,
 * focus, selection and scroll across roots by path. Changes gather for 500 ms and then list again
 * only the loaded folders they affect, as VS Code's Explorer does; a rescan, which stands for the
 * changes the backend dropped below its folders, lists again every loaded folder there; and after
 * records were lost every loaded folder lists again.
 *
 * It follows the file the overlay's active tab shows, as VS Code's Explorer follows the active
 * editor: what `files.exclude` and `.gitignore` files hide shows on the way to that file, and the
 * file can be revealed.
 */
export class ExplorerTree implements ExplorerFindTree {
	/** The file the overlay's active tab shows; null without tabs. */
	#activeFile: string | null = null;
	/** The refreshes that drew the entries on the way to the active file, which a reveal waits for. */
	#activeRefresh: Promise<void> = RESOLVED;
	#current: RootTree | null = null;
	#disposed = false;
	/** Loaded folders that changes touched, listed again when the delay ends. */
	readonly #due = new Set<string>();
	#excludesGitIgnore: boolean;
	/** The shown tree whose expanded folders changed, saved once its operation's events are through. */
	#expansionChanged: RootTree | null = null;
	readonly #listeners = new Set<() => void>();
	/** Created with a machine's first snapshot, which gives its path rules. */
	#listings: ExplorerListings | null = null;
	readonly #locale: OrchbeeLocale;
	readonly #memory: ExplorerViewMemory;
	/** A new root's tree while it loads. */
	#pending: RootTree | null = null;
	/** The reveal asked last, which ends the one before. */
	#latestReveal: ExplorerReveal | null = null;
	/** A reveal asked while no tree showed, made once one does unless it was called off first. */
	#pendingReveal: ExplorerReveal | null = null;
	#progress = false;
	#progressTimer: ReturnType<typeof setTimeout> | null = null;
	readonly #reportUnreadable: (name: string, error: FileError) => void;
	/**
	 * Whether the Explorer has shown its root's tree as it is now, an error or no directory since it
	 * opened or came back.
	 */
	#settled = false;
	/**
	 * The machine's first snapshot's, which hold for its listings until the session follows the
	 * Workspace's files to another machine.
	 */
	#rules: FilePathRules | null = null;
	/** The machine whose files the listings and the trees are of; null before the first event. */
	#machine: string | null = null;
	readonly #session: FileWorkspaceSession;
	/** Records were lost, so the next snapshot lists every loaded folder again. */
	#stale = false;
	#state: ExplorerTreeState = LOADING;
	#timer: ReturnType<typeof setTimeout> | null = null;
	/** Ends following the session; null while the tree rests. */
	#unsubscribe: (() => void) | null;

	constructor(options: ExplorerTreeOptions) {
		this.#excludesGitIgnore = options.excludesGitIgnore ?? false;
		this.#locale = options.locale;
		this.#memory = options.memory;
		this.#reportUnreadable = options.reportUnreadable;
		this.#session = options.session;
		this.#unsubscribe = options.session.subscribe((event) => this.#follow(event));
	}

	get state(): ExplorerTreeState {
		return this.#state;
	}

	/** Whether a listing has run long enough for the progress bar to show. */
	get progress(): boolean {
		return this.#progress;
	}

	/** Whether it hides what `.gitignore` files ignore, VS Code's `explorer.excludeGitIgnore`. */
	get excludesGitIgnore(): boolean {
		return this.#excludesGitIgnore;
	}

	/** Follows the setting: every loaded folder lists again, a filtering find's once it ends. */
	setExcludesGitIgnore(excludes: boolean): void {
		if (this.#excludesGitIgnore === excludes) return;
		this.#excludesGitIgnore = excludes;
		const listings = this.#listings;
		if (this.#disposed || listings === null) return;
		for (const tree of [this.#current, this.#pending]) {
			if (tree !== null) listings.invalidateWithin(tree.root);
		}
		const current = this.#current;
		if (current !== null && current.filtered === null) this.#reload(current);
	}

	/** About how many bytes what it holds takes. */
	get weight(): number {
		return (this.#listings?.entries ?? 0) * ENTRY_BYTES;
	}

	/** Whether the folder it shows, if it shows any, is this root. */
	isOf(root: FileRoot, rules: FilePathRules): boolean {
		const state = this.#state;
		if (state.kind === 'loading') return true;
		if (state.kind === 'none' || root.state === 'none') return state.kind === root.state;
		return filePathKey(state.root, rules) === filePathKey(root.path, rules);
	}

	/** Whether a filtering find runs in the shown tree, which Refresh Explorer waits for. */
	get filtering(): boolean {
		return this.#current?.finding === true;
	}

	/** The file session the tree shows. */
	get session(): FileWorkspaceSession {
		return this.#session;
	}

	/** Hears every change of `state` and `progress`; bound, for `useSyncExternalStore`. */
	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/**
	 * Lists every loaded folder again, as Refresh Explorer does; a root's first listing runs anyway.
	 * While a filtering find runs or its end restores the view, it does nothing, as VS Code's Explorer
	 * then refreshes nothing.
	 */
	refresh(): void {
		const current = this.#current;
		if (current !== null && this.#state.kind !== 'opening' && current.filtered === null) {
			this.#reload(current);
		}
	}

	/**
	 * Begins a filtering find in `model`'s tree while it shows, as VS Code's Explorer find begins its
	 * session when it starts to look. The view from before the first such find returns with
	 * `endFound`; meanwhile the expanded folders are neither saved nor remembered.
	 */
	startFound(model: VirtualTreeModel<string, ExplorerItem>): void {
		const tree = this.#current;
		if (tree === null || tree.model !== model || tree.finding) return;
		// A find that ends restores its view before it drops it, so a new one keeps that view.
		tree.filtered ??= model.viewState();
		tree.finding = true;
		this.#notify();
	}

	/**
	 * Shows what a filtering find found in `model`'s tree while it shows, as VS Code's Explorer find
	 * adds placeholders and lists its tree again with every folder expanded: each folder holds the
	 * items found in it besides its own, one the tree never read holds only those, and the folders
	 * above them expand.
	 */
	async showFound(
		model: VirtualTreeModel<string, ExplorerItem>,
		found: ExplorerFound,
	): Promise<void> {
		const tree = this.#current;
		if (tree === null || tree.model !== model || !tree.finding) return;
		tree.source.found = found.children;
		// Collapsed folders forget their children, so they read them with the items found on expanding.
		await model.refresh(null, { recursive: true }).catch(() => undefined);
		if (this.#current !== tree || tree.source.found !== found.children) return;
		const view = model.viewState();
		await model
			.restoreViewState({ ...view, expanded: [...new Set([...view.expanded, ...found.folders])] })
			.catch(() => undefined);
	}

	/**
	 * Ends a filtering find in `model`'s tree: takes its items out and restores the view from before
	 * it, as VS Code's Explorer find stops filtering and then restores its tree's view state.
	 */
	async endFound(model: VirtualTreeModel<string, ExplorerItem>): Promise<void> {
		const tree = this.#current;
		const saved = tree?.filtered ?? null;
		if (tree === null || tree.model !== model || saved === null || !tree.finding) return;
		tree.finding = false;
		tree.source.found = null;
		this.#notify();
		const kept = new Set(saved.expanded);
		for (const key of model.viewState().expanded) {
			if (!kept.has(key)) model.collapse(key);
		}
		// The placeholders go as the folders list again, collapsed ones once they expand.
		await model.refresh(null, { recursive: true }).catch(() => undefined);
		// A filtering find that began meanwhile keeps the view from before the first.
		if (this.#current !== tree || tree.finding) return;
		await model.restoreViewState(saved).catch(() => undefined);
		if (this.#current !== tree || tree.finding) return;
		// The view is the person's again, which the expanded folders saved before the find match.
		tree.filtered = null;
		this.#notify();
	}

	/**
	 * Follows the file the overlay's active tab shows. What is hidden shows on the way to it, as VS
	 * Code's Explorer shows the files open in its visible editors and the folders holding them, so
	 * the outermost folder where that changes draws its children again. Listings follow what
	 * `files.exclude` hides only on that way, so a folder holding such an entry the way newly passes
	 * through lists again.
	 */
	setActiveFile(path: string | null): void {
		// A file opened anew after its tab closed is revealed anew.
		if (path === null && this.#current !== null) this.#current.revealed = null;
		const previous = this.#activeFile;
		this.#activeFile = path;
		const listings = this.#listings;
		const rules = this.#rules;
		if (this.#disposed || listings === null || rules === null) return;
		const key = path === null ? null : filePathKey(path, rules);
		if (key === (previous === null ? null : filePathKey(previous, rules))) return;
		const refreshes: Promise<void>[] = [];
		for (const tree of [this.#current, this.#pending]) {
			if (tree === null) continue;
			const way = path === null ? [] : excludedOnWay(tree.root, path, listings, rules);
			for (const { entry, folder } of way) {
				if (previous === null || !isFilePathWithin(previous, entry, rules)) {
					listings.invalidate(filePathKey(folder, rules));
				}
			}
			const folders = new Set<string>();
			for (const each of [previous, path]) {
				const outer =
					each === null ? undefined : excludedOnWay(tree.root, each, listings, rules)[0];
				if (outer !== undefined) folders.add(filePathKey(outer.folder, rules));
			}
			for (const folder of outermost([...folders], rules)) {
				refreshes.push(
					tree.model.refresh(folder === tree.key ? null : folder).catch(() => undefined),
				);
			}
		}
		this.#activeRefresh =
			refreshes.length === 0 ? RESOLVED : Promise.all(refreshes).then(() => undefined);
	}

	/**
	 * Reveals a file below the root, as VS Code's Explorer reveals the active editor's file: unless its
	 * row holds the focus and the only selection already, the folders above it expand one after
	 * another, the view scrolls the row to its middle unless it shows already, and the row takes the
	 * focus and the selection. A file at or below a folder `explorer.autoRevealExclude` names stays as
	 * it is, and so does the file revealed last, which leaves the person where they went since. A
	 * reveal asked while no tree shows waits for one; another root ends it, and so does the next
	 * reveal.
	 */
	revealFile(path: string, signal: AbortSignal): void {
		this.#askReveal({ automatic: true, path, signal });
	}

	/**
	 * Reveals a file below the root as `revealFile` does, wherever it is and also while its row is the
	 * selected one, as VS Code's forced reveal does.
	 */
	selectFile(path: string): void {
		this.#askReveal({ automatic: false, path, signal: null });
	}

	/**
	 * Inserts the row for a new file's or folder's name in a folder of the shown tree, as VS Code's
	 * Explorer does: the folder expands and draws the row, which scrolls into sight. Resolves the
	 * row's key once it shows, or null when the tree changed meanwhile or another row took its place.
	 */
	async beginNew(folder: string, directory: boolean): Promise<string | null> {
		const tree = this.#current;
		if (tree === null || this.#state.kind !== 'tree') return null;
		const { model, rules, source } = tree;
		const item: ExplorerItem = {
			directory,
			entry: {
				ignored: false,
				mtimeMs: 0,
				name: '',
				readonly: false,
				size: 0,
				symlink: false,
				type: directory ? 'directory' : 'file',
				unrepresentable: false,
			},
			excluded: false,
			name: '',
			path: filePathChild(folder, NEW_ITEM_NAME, rules),
		};
		const folderKey = filePathKey(folder, rules);
		source.newItem = { folder: folderKey, item };
		const row = folderKey === tree.key ? null : folderKey;
		if (row !== null) await model.expand(row).catch(() => undefined);
		await model.refresh(row).catch(() => undefined);
		const key = source.key(item);
		if (this.#current !== tree || source.newItem?.item !== item) return null;
		// The folder could not be listed, or hides below a collapsed folder.
		if (model.indexOf(key) < 0) {
			this.endNew();
			return null;
		}
		model.reveal(key);
		return key;
	}

	/** Takes the row for a new item's name away again. */
	endNew(): void {
		const tree = this.#current;
		const created = tree?.source.newItem ?? null;
		if (tree === null || created === null) return;
		tree.source.newItem = null;
		void tree.model.refresh(created.folder === tree.key ? null : created.folder).catch(() => {
			// The folder went meanwhile.
		});
	}

	/**
	 * Whether a folder's listing has a child the name names, as its machine compares names, other
	 * than the item keyed `except`.
	 */
	hasChild(folder: string, name: string, except: string | null): boolean {
		const listings = this.#listings;
		const rules = this.#rules;
		return (
			listings !== null &&
			rules !== null &&
			listings.hasChild(filePathKey(folder, rules), name, except)
		);
	}

	/**
	 * Lists folders of the shown tree again at once after the Explorer changed them, as VS Code's
	 * Explorer applies its own operations to its tree before the watcher reports them, and settles
	 * once the tree shows their new children.
	 */
	async settle(folders: readonly string[]): Promise<void> {
		const tree = this.#current;
		const listings = this.#listings;
		if (tree === null || listings === null) return;
		const keys = [...new Set(folders.map((folder) => filePathKey(folder, tree.rules)))].filter(
			(key) => listings.lists(key),
		);
		for (const key of keys) listings.invalidate(key);
		await Promise.all(
			outermost(keys, tree.rules).map((key) =>
				tree.model.refresh(key === tree.key ? null : key).catch(() => undefined),
			),
		);
	}

	/**
	 * Lists the folders a rename changed again and keeps what the tree showed of the item at its new
	 * path, its expanded folders, focus and selection, as VS Code's Explorer renames its item in place.
	 */
	async settleRename(from: string, to: string): Promise<void> {
		const tree = this.#current;
		if (tree === null) return;
		const { model, rules } = tree;
		const fromKey = filePathKey(from, rules);
		const toKey = filePathKey(to, rules);
		const carried = (key: string): string =>
			isFilePathWithin(key, fromKey, rules) ? `${toKey}${key.slice(fromKey.length)}` : key;
		const { expanded, focus, selection } = model.viewState();
		const parents = [from, to].flatMap((path) => filePathParent(path, rules) ?? []);
		await this.settle(parents);
		// A rename in case alone keeps the keys, and with them what the tree shows.
		const moved =
			fromKey === toKey
				? []
				: expanded
						.filter((key) => isFilePathWithin(key, fromKey, rules))
						.map(carried)
						.sort((one, other) => one.length - other.length);
		for (const key of moved) {
			if (this.#current !== tree) return;
			await model.expand(key).catch(() => undefined);
		}
		if (this.#current !== tree) return;
		if (focus !== null) model.setFocus(carried(focus));
		model.setSelection(selection.map(carried));
	}

	/**
	 * Selects an item below the root as VS Code's Explorer selects what it created or pasted: the
	 * folders above it expand, its row scrolls to the middle unless it shows already, and it takes
	 * the focus and the selection.
	 */
	async select(path: string): Promise<void> {
		const tree = this.#current;
		if (tree === null) return;
		const { model, root, rules } = tree;
		if (!isBelow(root, path, rules)) return;
		for (const folder of foldersBetween(root, path, rules)) {
			if (this.#current !== tree) return;
			await model.expand(filePathKey(folder, rules)).catch(() => undefined);
		}
		const key = filePathKey(path, rules);
		if (this.#current !== tree || model.indexOf(key) < 0) return;
		model.reveal(key, { onlyOutOfSight: true, relativeTop: 0.5 });
		model.setFocus(key);
		model.setSelection([key]);
	}

	/**
	 * Stands still until `wake`, as while no view shows it: what it shows stays as it is, and it
	 * follows nothing and has the machine keep no folder loaded.
	 */
	rest(): void {
		if (this.#disposed || this.#unsubscribe === null) return;
		this.#unsubscribe();
		this.#unsubscribe = null;
		this.#saveExpansion();
		if (this.#timer !== null) clearTimeout(this.#timer);
		this.#timer = null;
		this.#due.clear();
		if (this.#pending !== null) {
			// The root moved, and the rows shown meanwhile are of the folder it left.
			this.#cancelPending();
			this.#drop();
			this.#setState(LOADING);
		}
		this.#noteBusy(false);
		const current = this.#current;
		if (current !== null) this.#memory.rememberView(current.key, viewOf(current));
		this.#listings?.rest((key) => current?.source.reads(key) === true);
	}

	/** Follows the files again, and lists every loaded folder again behind what it shows of them. */
	wake(): void {
		if (this.#disposed || this.#unsubscribe !== null) return;
		// Nothing told it what changed meanwhile.
		this.#stale = true;
		this.#settled = false;
		this.#listings?.wake();
		this.#unsubscribe = this.#session.subscribe((event) => this.#follow(event));
	}

	dispose(): void {
		if (this.#disposed) return;
		this.rest();
		this.#disposed = true;
		this.#listeners.clear();
		this.#pendingReveal = null;
		const current = this.#current;
		this.#current = null;
		current?.unsubscribe?.();
		current?.model.dispose();
		this.#listings?.releaseAll();
	}

	#follow(event: FileRootEvent): void {
		if (this.#disposed) return;
		switch (event.kind) {
			case 'gap':
				this.#stale = true;
				this.#followMachine();
				return;
			case 'snapshot': {
				this.#followMachine();
				const rules = (this.#rules ??= event.rules);
				const listings = this.#listings ?? this.#list(rules);
				const stale = this.#stale;
				this.#stale = false;
				// The records that were lost may include changes to any loaded folder.
				if (stale) listings.forgetHeld();
				this.#bind(listings, rules, event.root, stale);
				return;
			}
			case 'update': {
				const listings = this.#listings;
				const rules = this.#rules;
				if (listings === null || rules === null) return;
				if (event.root !== null) this.#bind(listings, rules, event.root, false);
				for (const change of event.changes) this.#note(listings, rules, change);
				for (const folder of event.rescan) this.#rescan(listings, folder);
			}
		}
	}

	#bind(listings: ExplorerListings, rules: FilePathRules, root: FileRoot, stale: boolean): void {
		if (root.state === 'none') {
			this.#cancelPending();
			this.#drop();
			this.#setState(NONE);
			return;
		}
		const key = filePathKey(root.path, rules);
		if (root.state === 'missing') {
			this.#cancelPending();
			// The tree stays, expansion and all, for the root to come back to.
			if (this.#current?.key !== key) this.#drop();
			this.#setState({
				error: null,
				kind: 'unresolved',
				name: rootName(root.path, rules),
				root: root.path,
			});
			return;
		}
		const current = this.#current;
		if (this.#pending?.key === key) return;
		if (current?.key === key) {
			this.#cancelPending();
			// The root came back, or records about it were lost.
			if (stale || this.#state.kind !== 'tree') {
				if (this.#state.kind === 'opening') this.#setState(openingTree(current.root, rules));
				this.#reload(current);
			}
			return;
		}
		this.#load(listings, rules, root.path);
	}

	#load(listings: ExplorerListings, rules: FilePathRules, root: string): void {
		this.#cancelPending();
		const key = filePathKey(root, rules);
		const source = new ExplorerTreeSource({
			activeFile: () => this.#activeFile,
			ignoreRoot: () => (this.#excludesGitIgnore ? root : null),
			listings,
			onGone: (folder) => {
				// Its deletion is usually on the way; the parent listing again drops it either way.
				const parent = filePathParent(folder.path, rules);
				if (parent !== null) this.#noteFolder(listings, filePathKey(parent, rules));
			},
			onUnreadable: (folder, error) => {
				if (!this.#disposed) this.#reportUnreadable(folder.name, error);
			},
			rules,
		});
		const model = new VirtualTreeModel<string, ExplorerItem>({
			input: {
				directory: true,
				entry: null,
				excluded: false,
				name: rootName(root, rules),
				path: root,
			},
			source,
		});
		const current = this.#current;
		const restore = this.#memory.restore(
			key,
			current === null ? null : { root: current.key, state: viewOf(current) },
			rules,
		);
		const tree: RootTree = {
			filtered: null,
			finding: false,
			key,
			model,
			previousRoot: restore.previousRoot,
			revealed: null,
			root,
			rules,
			source,
			unsubscribe: null,
		};
		this.#pending = tree;
		// A shown tree stays until the new one has loaded; anything else gives way to the new title.
		if (this.#state.kind !== 'tree') this.#setState(openingTree(root, rules));
		model.restoreViewState(restore.state).then(
			() => this.#adopt(tree, null),
			(error: unknown) => this.#adopt(tree, rootFailure(error)),
		);
	}

	/** Shows a new root's tree once it has loaded, or the error row when its root failed to. */
	#adopt(tree: RootTree, error: FileError | null): void {
		if (this.#pending !== tree) return;
		this.#pending = null;
		const previous = this.#current;
		if (error === null && previous !== null && tree.previousRoot !== null) {
			// The replaced tree's rows sit below its root's row now, one row further down.
			const index = tree.model.indexOf(tree.previousRoot);
			if (index >= 0) {
				tree.model.setScrollTop(index * EXPLORER_ROW_HEIGHT + previous.model.scrollTop);
			}
		}
		this.#current = tree;
		if (previous !== null) {
			this.#memory.rememberView(previous.key, viewOf(previous));
			this.#discard(previous, tree);
		}
		tree.unsubscribe = tree.model.subscribe((event) => {
			if (this.#current !== tree) return;
			if (event.kind === 'collapse') this.#noteExpansionChange(tree);
			this.#relistOutdated(tree);
		});
		this.#setState(error === null ? shownTree(tree) : unresolvedTree(tree, error));
		// Folders a change reached while the tree loaded list again, with those drawn unwatched.
		const listings = this.#listings;
		if (listings === null) return;
		for (const key of tree.source.takeOutdated()) listings.invalidate(key);
		this.#refreshOutdated(
			tree,
			tree.source.readFolders().filter((key) => listings.peek(key) === null),
		);
	}

	/** Saves the expanded folders once for an operation that changes several, as a reveal does. */
	#noteExpansionChange(tree: RootTree): void {
		// What a filtering find expands is not the person's.
		if (tree.filtered !== null) return;
		if (this.#expansionChanged === null) queueMicrotask(() => this.#saveExpansion());
		else if (this.#expansionChanged !== tree) this.#saveExpansion();
		this.#expansionChanged = tree;
	}

	#saveExpansion(): void {
		const tree = this.#expansionChanged;
		if (tree === null) return;
		this.#expansionChanged = null;
		this.#memory.noteExpansion(tree.key, viewOf(tree).expanded, tree.rules);
	}

	/** Lists again the folders a tree drew from listings that may lack changes. */
	#relistOutdated(tree: RootTree): void {
		// A tree at rest lists them all again as it wakes.
		if (this.#unsubscribe === null) return;
		const listings = this.#listings;
		const outdated = tree.source.takeOutdated();
		if (listings === null || outdated.length === 0) return;
		for (const key of outdated) listings.invalidate(key);
		this.#refreshOutdated(tree, outdated);
	}

	#refreshOutdated(tree: RootTree, keys: readonly string[]): void {
		for (const key of outermost(keys, tree.rules)) {
			tree.model
				.refresh(key === tree.key ? null : key)
				.catch(() => undefined)
				.then(() => {
					if (this.#current === tree) this.#relistOutdated(tree);
				});
		}
	}

	#reload(tree: RootTree): void {
		const listings = this.#listings;
		if (listings !== null) {
			// The folders that waited to list again do with the others.
			tree.source.takeOutdated();
			for (const key of tree.source.readFolders()) listings.invalidate(key);
		}
		tree.model.refresh(null, { recursive: true }).then(
			() => {
				if (this.#current !== tree) return;
				this.#settled = true;
				if (this.#state.kind === 'tree' && this.#state.model === tree.model) return;
				this.#setState(shownTree(tree));
			},
			(error: unknown) => {
				if (this.#current === tree) this.#setState(unresolvedTree(tree, rootFailure(error)));
			},
		);
	}

	#cancelPending(): void {
		const pending = this.#pending;
		if (pending === null) return;
		this.#pending = null;
		this.#discard(pending, this.#current);
	}

	/** The listings of the machine that holds the Workspace's files, under its path rules. */
	#list(rules: FilePathRules): ExplorerListings {
		const listings: ExplorerListings = new ExplorerListings({
			locale: this.#locale,
			// A listing still running on a machine the files left shows no progress.
			onBusy: (busy) => {
				if (this.#listings === listings) this.#noteBusy(busy);
			},
			rules,
			tree: this.#session.tree,
		});
		this.#listings = listings;
		return listings;
	}

	/**
	 * Lets go of the trees and listings of a machine the Workspace's files left, which name nothing on
	 * the machine that holds them now, whose tree takes their place as it opens.
	 */
	#followMachine(): void {
		const { machine } = this.#session;
		const left = this.#machine;
		this.#machine = machine;
		if (left === null || left === machine) return;
		this.#cancelPending();
		this.#drop();
		this.#listings?.releaseAll();
		this.#listings = null;
		this.#rules = null;
		this.#stale = false;
		this.#noteBusy(false);
		this.#setState(LOADING);
	}

	#drop(): void {
		const current = this.#current;
		if (current === null) return;
		this.#current = null;
		this.#memory.rememberView(current.key, viewOf(current));
		this.#discard(current, null);
	}

	/**
	 * Disposes a tree and releases the folders only it read; `kept` names the tree that stays, whose
	 * folders the Server keeps loaded for it, since a session holds each folder once.
	 */
	#discard(tree: RootTree, kept: RootTree | null): void {
		tree.unsubscribe?.();
		tree.unsubscribe = null;
		tree.model.dispose();
		this.#listings?.release(
			tree.source.readFolders().filter((key) => kept === null || !kept.source.reads(key)),
		);
	}

	#note(listings: ExplorerListings, rules: FilePathRules, change: FileChange): void {
		const parent = filePathParent(change.path, rules);
		if (parent === null) return;
		const name = filePathName(change.path, rules);
		// What it ignores below its folder may differ, even where no entry came or went.
		if (this.#excludesGitIgnore && name === GIT_IGNORE_NAME) this.#rescan(listings, parent);
		if (change.type === 'changed') return;
		const key = filePathKey(parent, rules);
		// A listing on its way may have read the folder before the change, whatever it shows now.
		listings.noteChange(key);
		if (!listings.lists(key)) return;
		// What `files.exclude` hides by name shows only on the way to the active file, and the folder
		// that holds it lists again once that way comes to pass through it.
		if (isExcludedByDefault(name) && !this.#onActiveWay(change.path, rules)) return;
		const listed = listings.lists(key, name);
		// A new entry matters only where the listing lacks it, a deleted one only where it has it.
		if (change.type === 'added' ? listed : !listed) return;
		this.#noteFolder(listings, key);
	}

	/** Whether a path is the active file or a folder holding it. */
	#onActiveWay(path: string, rules: FilePathRules): boolean {
		const active = this.#activeFile;
		return active !== null && isFilePathWithin(active, path, rules);
	}

	#noteFolder(listings: ExplorerListings, key: string): void {
		if (!listings.lists(key)) return;
		listings.invalidate(key);
		this.#schedule(key);
	}

	/**
	 * Every folder loaded at or below `folder` lists again, since the root stream dropped changes
	 * there or its `.gitignore` changed, and so does each folder listing when that came, which may
	 * predate the change: the backend sends a rescan, after which it expects this, where the first
	 * dropped change would have gone, ahead of later replies.
	 */
	#rescan(listings: ExplorerListings, folder: string): void {
		for (const key of listings.invalidateWithin(folder)) this.#schedule(key);
	}

	/** Lists a folder the shown tree read again, once changes have gathered. */
	#schedule(key: string): void {
		if (this.#unsubscribe === null || this.#current?.source.reads(key) !== true) return;
		this.#due.add(key);
		this.#timer ??= setTimeout(() => this.#flush(), CHANGE_DELAY_MILLISECONDS);
	}

	#flush(): void {
		this.#timer = null;
		const due = [...this.#due];
		this.#due.clear();
		const current = this.#current;
		// A root that is gone lists nothing; when it returns, every loaded folder lists again.
		if (current === null || this.#state.kind !== 'tree') return;
		// A folder deleted meanwhile shows empty until its parent lists again and drops it.
		this.#refreshOutdated(current, due);
	}

	#noteBusy(busy: boolean): void {
		if (this.#disposed) return;
		if (busy) {
			this.#progressTimer ??= setTimeout(
				() => {
					this.#progressTimer = null;
					this.#setProgress(true);
				},
				this.#settled ? PROGRESS_DELAY_MILLISECONDS : RESTORE_PROGRESS_DELAY_MILLISECONDS,
			);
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

	#notify(): void {
		for (const listener of this.#listeners) listener();
	}

	#setState(state: ExplorerTreeState): void {
		if (this.#disposed) return;
		this.#state = state;
		if (state.kind !== 'loading' && state.kind !== 'opening') this.#settled = true;
		this.#notify();
		const reveal = this.#pendingReveal;
		const current = this.#current;
		if (reveal === null || current === null || state.kind !== 'tree') return;
		this.#pendingReveal = null;
		void this.#reveal(current, reveal);
	}

	#askReveal(reveal: ExplorerReveal): void {
		this.#latestReveal = reveal;
		this.#pendingReveal = null;
		const current = this.#current;
		if (current !== null && this.#state.kind === 'tree') void this.#reveal(current, reveal);
		else this.#pendingReveal = reveal;
	}

	async #reveal(tree: RootTree, reveal: ExplorerReveal): Promise<void> {
		const { model, root, rules } = tree;
		const { automatic, path, signal } = reveal;
		const key = filePathKey(path, rules);
		const over = (): boolean =>
			signal?.aborted === true || this.#latestReveal !== reveal || this.#current !== tree;
		if (signal?.aborted === true || !isBelow(root, path, rules)) return;
		const folders = foldersBetween(root, path, rules);
		if (automatic) {
			if (tree.revealed === key) return;
			if (model.focus === key && model.selection.size === 1 && model.selection.has(key)) {
				tree.revealed = key;
				return;
			}
			if ([...folders, path].some((each) => AUTO_REVEAL_EXCLUDED.has(filePathName(each, rules)))) {
				return;
			}
		}
		// What is hidden on the way shows once the tree has drawn it for this file.
		await this.#activeRefresh;
		for (const folder of folders) {
			if (over()) return;
			await model.expand(filePathKey(folder, rules)).catch(() => undefined);
		}
		if (over() || model.indexOf(key) < 0) return;
		if (automatic) tree.revealed = key;
		model.reveal(key, { onlyOutOfSight: true, relativeTop: 0.5 });
		model.setFocus(key);
		model.setSelection([key]);
	}
}
