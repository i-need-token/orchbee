import {
	filePathKey,
	type FileError,
	type FilePathRules,
	type FileResource,
	type FileRoot,
	type FileRootEvent,
	type FileWorkspaceSession,
} from '../../file-session';
import {
	extractQuickOpenRange,
	prepareFuzzyQuery,
	removeQuickOpenHistory,
	resolveQuickOpenPath,
	scopeQuickOpenHistory,
	type FuzzyItemComparer,
	type FuzzyQuery,
	type QuickOpenHistory,
	type QuickOpenRange,
} from '../model';
import type { QuickOpenFileLists, QuickOpenListTarget } from './QuickOpenFileLists';
import {
	matchQuickOpenHistory,
	QUICK_OPEN_MAXIMUM_FILES,
	QUICK_OPEN_REMOVE_BUTTON,
	quickOpenEntries,
	rankQuickOpenFiles,
	typedQuickOpenPick,
	type QuickOpenPick,
	type QuickOpenPickContext,
	type QuickOpenRowTexts,
	type QuickOpenUpdate,
	type QuickOpenValue,
} from './quick-open-picks';

/**
 * VS Code's merge delay for Quick Open's history: how long it waits for the file results before it
 * shows the history alone.
 */
const MERGE_DELAY_MILLISECONDS = 200;
/** VS Code's file query delayer: how long typing pauses before a search while no list is made. */
const SEARCH_DELAY_MILLISECONDS = 200;

/** Quick Open's copy, in the person's language. */
export interface QuickOpenTexts extends QuickOpenRowTexts {
	readonly fileResultsTruncated: string;
	readonly goToLineWithoutEditor: string;
	readonly noResults: string;
	readonly noResultsTruncated: string;
	readonly searchFailed: string;
}

/** What one Workspace keeps for Quick Open from one open to the next. */
interface QuickOpenWorkspace {
	readonly lists: QuickOpenFileLists;
	/** The Workspace's history now. */
	history(): QuickOpenHistory;
	/** Replaces the Workspace's history and saves it. */
	keep(history: QuickOpenHistory): void;
}

interface QuickOpenRunOptions {
	/** Whether Go to Line would open now, which a typed `:` hands over to. */
	readonly canGoToLine: () => boolean;
	readonly comparer: FuzzyItemComparer;
	/** Ends the pick, as when another session takes over from it. */
	readonly end: () => void;
	readonly goToLine: () => void;
	readonly searchActions: () => void;
	readonly session: FileWorkspaceSession;
	readonly texts: QuickOpenTexts;
	/** Whether a tab of the Workspace holds unsaved edits of a file. */
	readonly unsaved: (resource: FileResource) => boolean;
	readonly workspace: QuickOpenWorkspace;
}

/** The pick's latest call for rows: the text and where its rows show. */
interface QuickOpenAsk {
	readonly show: (update: QuickOpenUpdate) => void;
	readonly signal: AbortSignal;
	readonly text: string;
}

/** One search for the rows of a text's file part. */
interface QuickOpenPass {
	complete: boolean;
	readonly controller: AbortController;
	readonly filter: string;
}

/** What the file search found for a query. */
interface QuickOpenFound {
	readonly failure: FileError | null;
	readonly files: readonly QuickOpenPick[];
	readonly truncated: boolean;
}

const NOTHING_FOUND: QuickOpenFound = Object.freeze({ failure: null, files: [], truncated: false });

/** What the file search answered: its files, as it found them. */
interface QuickOpenSearched {
	readonly failure: FileError | null;
	readonly resources: readonly FileResource[];
	readonly truncated: boolean;
}

const NO_SEARCH: QuickOpenSearched = Object.freeze({
	failure: null,
	resources: [],
	truncated: false,
});

function keyOf({ resource }: QuickOpenPick): string {
	return resource.key;
}

function sameRoot(one: FileRoot | null, other: FileRoot): boolean {
	if (one === null || one.state !== other.state) return false;
	return one.state === 'none' || other.state === 'none' || one.path === other.path;
}

/** Waits, and answers whether the wait ran its course before the signal aborted. */
function waited(milliseconds: number, signal: AbortSignal): Promise<boolean> {
	return new Promise((resolve) => {
		if (signal.aborted) {
			resolve(false);
			return;
		}
		const onAbort = (): void => {
			clearTimeout(timer);
			resolve(false);
		};
		const timer = setTimeout(() => {
			signal.removeEventListener('abort', onAbort);
			resolve(true);
		}, milliseconds);
		signal.addEventListener('abort', onAbort, { once: true });
	});
}

/**
 * One open of Quick Open: VS Code's anything provider for its files session. It follows the root
 * the Workspace's session reports, puts the history away or brings it back as the root moves, and
 * finds the rows for each text: the recently opened files, then the file results the root's list
 * finds and the paths typed, merged as VS Code merges its fast and slow picks. A `>` hands over to
 * Action search and a `:` to Go to Line. A root that moves while it shows makes a list for the new
 * root and finds the text's rows again, keeping the rows shown until they come.
 */
export class QuickOpenRun {
	readonly #ended = new AbortController();
	readonly #options: QuickOpenRunOptions;
	#ask: QuickOpenAsk | null = null;
	/** Set once the text named another session, which the pick no longer finds rows for. */
	#handedOff = false;
	/** The current pass's recently opened files, which a press of a row's button changes. */
	#history: readonly QuickOpenPick[] = [];
	/** The home directory of the Workspace's machine, once a typed `~` needs it. */
	#home: Promise<string | null> | null = null;
	/** The rows shown last, which a removal and a slow search keep. */
	#lastUpdate: QuickOpenUpdate | null = null;
	#pass: QuickOpenPass | null = null;
	#range: QuickOpenRange | null = null;
	#root: FileRoot | null = null;
	#rules: FilePathRules | null = null;
	readonly #unsubscribe: () => void;

	constructor(options: QuickOpenRunOptions) {
		this.#options = options;
		this.#unsubscribe = options.session.subscribe((event) => this.#follow(event));
	}

	/** Where the chosen file opens, as typed after its name; null for nowhere in particular. */
	get range(): QuickOpenRange | null {
		return this.#range;
	}

	/** Stops following the root and finding rows. */
	dispose(): void {
		this.#ended.abort();
		this.#unsubscribe();
		this.#pass?.controller.abort();
		this.#pass = null;
		this.#ask = null;
	}

	/** The pick's provider: the rows for the text its field holds. */
	readonly provide = (
		text: string,
		show: (update: QuickOpenUpdate) => void,
		signal: AbortSignal,
	): void => {
		if (this.#handedOff) return;
		const { canGoToLine, goToLine, searchActions, texts } = this.#options;
		if (text.startsWith('>')) {
			this.#handOff(signal, searchActions, false);
			return;
		}
		if (text.startsWith(':') && canGoToLine()) {
			this.#handOff(signal, goToLine, true);
			return;
		}
		const ask: QuickOpenAsk = { show, signal, text };
		this.#ask = ask;
		if (text.startsWith(':')) {
			this.#stop();
			this.#range = null;
			this.#present(ask, { empty: texts.goToLineWithoutEditor, entries: [], keepActive: false });
			return;
		}
		const { filter, range } = extractQuickOpenRange(text.trim());
		this.#range = range;
		// The rows wait for the root, which the session reports first.
		if (this.#rules === null) {
			this.#present(ask, { busy: true, empty: '', entries: [], keepActive: false });
			return;
		}
		const pass = this.#pass;
		// VS Code keeps the rows when only the position after the name changed.
		if (pass?.filter === filter && pass.complete) return;
		this.#run(ask, filter, pass?.filter === filter);
	};

	/** A press of a row's button: Remove from Recently Opened takes the file out of the history. */
	readonly press = (value: QuickOpenValue, buttonId: string): void => {
		if (buttonId !== QUICK_OPEN_REMOVE_BUTTON || value.source !== 'history') return;
		const { key } = value.resource;
		const { workspace } = this.#options;
		const history = workspace.history();
		const removed = removeQuickOpenHistory(history, key);
		if (removed !== history) workspace.keep(removed);
		this.#history = this.#history.filter(({ resource }) => resource.key !== key);
		const ask = this.#ask;
		const last = this.#lastUpdate;
		if (ask === null || last === null) return;
		// Only the row goes, as VS Code removes it; its separator stays.
		const entries = last.entries.filter(
			(entry) =>
				entry.kind !== 'item' ||
				entry.value.source !== 'history' ||
				entry.value.resource.key !== key,
		);
		this.#present(ask, { ...last, entries, keepActive: true });
	};

	#handOff(signal: AbortSignal, next: () => void, replaces: boolean): void {
		this.#handedOff = true;
		this.#stop();
		queueMicrotask(() => {
			if (signal.aborted) return;
			// Go to Line's field takes the pick's place; Action search opens once the pick has ended.
			if (!replaces) this.#options.end();
			next();
			if (!signal.aborted) this.#options.end();
		});
	}

	#stop(): void {
		this.#pass?.controller.abort();
		this.#pass = null;
	}

	#present(ask: QuickOpenAsk, update: QuickOpenUpdate): void {
		if (ask.signal.aborted) return;
		this.#lastUpdate = update;
		ask.show(update);
	}

	#follow(event: FileRootEvent): void {
		if (event.kind === 'gap') return;
		if (event.kind === 'snapshot') {
			const first = this.#rules === null;
			this.#rules = event.rules;
			if (first || !sameRoot(this.#root, event.root)) this.#moveTo(event.root, first);
			return;
		}
		if (event.root !== null && this.#rules !== null && !sameRoot(this.#root, event.root)) {
			this.#moveTo(event.root, false);
		}
	}

	#moveTo(root: FileRoot, first: boolean): void {
		const rules = this.#rules;
		if (rules === null) return;
		this.#root = root;
		const { session, workspace } = this.#options;
		if (root.state === 'present') {
			const history = workspace.history();
			const scoped = scopeQuickOpenHistory(history, root.path, rules);
			if (scoped !== history) workspace.keep(scoped);
		}
		workspace.lists.follow(session, root.state === 'present' ? root.path : null);
		const ask = this.#ask;
		if (ask === null || this.#handedOff || ask.text.startsWith(':')) return;
		this.#run(ask, extractQuickOpenRange(ask.text.trim()).filter, !first);
	}

	/**
	 * Finds a text's rows. A pass for a new text shows the history alone once the merge delay passes
	 * without the file results, as VS Code's fast picks; a pass again for the same text keeps the rows
	 * shown until its own come.
	 */
	#run(ask: QuickOpenAsk, filter: string, again: boolean): void {
		this.#pass?.controller.abort();
		const pass: QuickOpenPass = { complete: false, controller: new AbortController(), filter };
		this.#pass = pass;
		void this.#find(ask, pass, AbortSignal.any([ask.signal, pass.controller.signal]), again);
	}

	async #find(
		ask: QuickOpenAsk,
		pass: QuickOpenPass,
		signal: AbortSignal,
		again: boolean,
	): Promise<void> {
		const rules = this.#rules;
		const root = this.#root;
		if (rules === null || root === null) return;
		const { comparer, session, texts, unsaved, workspace } = this.#options;
		const context: QuickOpenPickContext = {
			comparer,
			root: root.state === 'none' ? null : root.path,
			rules,
		};
		const query = prepareFuzzyQuery(pass.filter, rules.separator);
		const history = matchQuickOpenHistory(workspace.history().entries, query, context);
		this.#history = history;
		if (query.normalized === '' || !session.capabilities.has('files-search')) {
			pass.complete = true;
			this.#present(ask, {
				empty: query.normalized === '' ? '' : texts.noResults,
				entries: quickOpenEntries(history, [], texts, unsaved),
				keepActive: again,
			});
			return;
		}
		let fastShown = false;
		let fast: ReturnType<typeof setTimeout> | undefined;
		if (!again) {
			fast = setTimeout(() => {
				if (signal.aborted) return;
				const last = this.#lastUpdate;
				if (this.#history.length > 0) {
					fastShown = true;
					this.#present(ask, {
						busy: true,
						empty: texts.noResults,
						entries: quickOpenEntries(this.#history, [], texts, unsaved),
						keepActive: false,
					});
				} else if (last !== null) {
					// VS Code skips history that matches nothing, so the rows shown stay, busy.
					this.#present(ask, { ...last, busy: true, keepActive: true });
				}
			}, MERGE_DELAY_MILLISECONDS);
			signal.addEventListener('abort', () => clearTimeout(fast), { once: true });
		}
		const found = await this.#findFiles(query, context, new Set(history.map(keyOf)), signal);
		clearTimeout(fast);
		if (signal.aborted) return;
		pass.complete = true;
		const rowTexts = found.truncated
			? { ...texts, fileResults: texts.fileResultsTruncated }
			: texts;
		let empty = found.truncated ? texts.noResultsTruncated : texts.noResults;
		if (found.failure !== null && found.failure.code !== 'cancelled') empty = texts.searchFailed;
		this.#present(ask, {
			empty,
			entries: quickOpenEntries(this.#history, found.files, rowTexts, unsaved),
			keepActive: again || fastShown,
		});
	}

	/**
	 * VS Code's file picks. A path typed whole that names a file is the only one, unless the history
	 * lists it; otherwise the root's list finds the files, a path typed below or past the root joins
	 * them, and the history's files stay out. Typing never lists a folder: a typed path is stated
	 * alone.
	 */
	async #findFiles(
		query: FuzzyQuery,
		context: QuickOpenPickContext,
		excluded: ReadonlySet<string>,
		signal: AbortSignal,
	): Promise<QuickOpenFound> {
		const { rules } = context;
		const root = this.#root?.state === 'present' ? this.#root.path : null;
		const typed = query.containsPathSeparator
			? resolveQuickOpenPath(await this.#untildify(query.original), rules, root)
			: null;
		if (typed?.absolute === true) {
			const resource = await this.#stat(typed.path, rules, signal);
			if (signal.aborted) return NOTHING_FOUND;
			if (resource !== null) {
				const files = excluded.has(resource.key) ? [] : [typedQuickOpenPick(resource, context)];
				return { failure: null, files, truncated: false };
			}
		}
		const target = root === null ? null : this.#options.workspace.lists.target();
		if (target === null && (typed === null || typed.absolute)) return NOTHING_FOUND;
		if (target !== null && !target.loaded) {
			if (!(await waited(SEARCH_DELAY_MILLISECONDS, signal))) return NOTHING_FOUND;
		}
		const [searched, typedBelow] = await Promise.all([
			target === null ? Promise.resolve(NO_SEARCH) : this.#search(target, query, rules, signal),
			typed === null || typed.absolute
				? Promise.resolve(null)
				: this.#stat(typed.path, rules, signal),
		]);
		if (signal.aborted) return NOTHING_FOUND;
		const candidates: { readonly resource: FileResource; readonly source: 'file' | 'typed' }[] = [];
		for (const resource of searched.resources) {
			if (excluded.has(resource.key) || resource.key === typedBelow?.key) continue;
			candidates.push({ resource, source: 'file' });
		}
		if (typedBelow !== null && !excluded.has(typedBelow.key)) {
			candidates.push({ resource: typedBelow, source: 'typed' });
		}
		return {
			failure: searched.failure,
			files: rankQuickOpenFiles(candidates, query, context),
			truncated: searched.truncated,
		};
	}

	/**
	 * VS Code's file search for Quick Open: a query of several words searches its first word, and
	 * again with every word when that one hit the limit, as the scorer then needs every word.
	 */
	async #search(
		target: QuickOpenListTarget,
		query: FuzzyQuery,
		rules: FilePathRules,
		signal: AbortSignal,
	): Promise<QuickOpenSearched> {
		const several = query.values.length > 1;
		const pattern = several ? (query.values[0]?.original ?? query.original) : query.original;
		const first = await target.list.find(pattern, QUICK_OPEN_MAXIMUM_FILES, signal);
		if (first.kind === 'error') return { failure: first.error, resources: [], truncated: false };
		const found = new Map<string, FileResource>();
		const add = (paths: readonly { readonly path: string }[]): void => {
			for (const { path } of paths) {
				const key = filePathKey(path, rules);
				if (!found.has(key)) found.set(key, { key, path });
			}
		};
		add(first.value.results);
		let { truncated } = first.value;
		if (first.value.limitHit && several) {
			const whole = await target.list.find(query.original, QUICK_OPEN_MAXIMUM_FILES, signal);
			if (whole.kind === 'error') return { failure: whole.error, resources: [], truncated };
			add(whole.value.results);
			truncated ||= whole.value.truncated;
		}
		return { failure: null, resources: [...found.values()], truncated };
	}

	/** A typed path with the home directory in place of a leading `~`, as VS Code takes one. */
	async #untildify(typed: string): Promise<string> {
		if (!/^~[/\\]/u.test(typed)) return typed;
		this.#home ??= this.#findHome();
		const home = await this.#home;
		return home === null ? typed : home + typed.slice(1);
	}

	async #findHome(): Promise<string | null> {
		const { session } = this.#options;
		if (!session.capabilities.has('files-edit')) return null;
		const opened = await session.pickers.open(this.#ended.signal);
		if (opened.kind === 'error') return null;
		opened.value.close();
		return opened.value.home;
	}

	/** The file a typed path names, stated alone; null where it names no file. */
	async #stat(
		path: string,
		rules: FilePathRules,
		signal: AbortSignal,
	): Promise<FileResource | null> {
		const result = await this.#options.session.search.statTyped(path, signal);
		if (result.kind === 'error') return null;
		const item = result.value;
		if (item.kind !== 'entry' || item.entry.type !== 'file') return null;
		return { key: filePathKey(item.path, rules), path: item.path };
	}
}
