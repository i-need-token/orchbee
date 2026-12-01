import type {
	CodeEditorSearchMatch,
	CodeEditorTextCodec,
	CodeEditorTextHandle,
	CodeEditorTextPlace,
} from '../../../code-editor';
import type { FileTabSearch, FileTabSearchResults } from '../../../file-overlay';
import {
	filePathKey,
	type FileError,
	type FilePathRules,
	type FileResource,
	type FileRootEvent,
	type FileSessionHold,
	type FileTextQuery,
	type FileTextSearchEnd,
} from '../../../file-session';
import {
	addSearched,
	planTextSearch,
	SEARCH_HISTORY_DELAY,
	searchRegexError,
	typedPatternDelay,
	type SearchedBoxHistories,
} from '../../model';
import { searchOpenTexts, type FileSearchOpenTexts } from '../../text-search';
import {
	sameSearchEditorConfig,
	searchEditorBoxes,
	searchEditorConfig,
	type SearchEditorBoxes,
} from './search-editor-config';
import { readSearchEditorFile, writeSearchEditorFile } from './search-editor-file';
import {
	searchEditorResults,
	SearchEditorMatches,
	type SearchEditorTexts,
} from './search-editor-results';
import { searchEditorLabel, searchEditorPath, searchEditorTarget } from './search-editor-target';

/** Where in a search editor the keys go. */
export type SearchEditorFocus = 'excludes' | 'includes' | 'results' | 'search';

/** What a search editor shows above its results. */
interface SearchEditorState {
	readonly boxes: SearchEditorBoxes;
	/** Why the last search failed; null unless it did. */
	readonly error: FileError | null;
	/** Why the search box's regular expression cannot be read; null while it can. */
	readonly invalidRegex: string | null;
	/** The match the keys moved to last, which a screen reader hears; null for none. */
	readonly match: CodeEditorSearchMatch | null;
	/** Run Search shows: the editor came back with its search, and without results. */
	readonly offersRun: boolean;
	/** Matched lines left out because they were too long to carry. */
	readonly omittedLongLines: number;
	/** The search has run for half a second. */
	readonly progress: boolean;
	/** Folders searched again without following links, which formed too many loops in them. */
	readonly symlinkLoops: readonly string[];
}

/** A search editor while it shows. */
interface SearchEditorShown {
	/** The box that takes the keys; null while it does not show. */
	readonly box: (
		target: Exclude<SearchEditorFocus, 'results'>,
	) => HTMLInputElement | HTMLTextAreaElement | null;
	/** The editor of its results; null until it shows. */
	readonly results: CodeEditorTextHandle | null;
}

/** How a search starts, and where the editor is once its results show. */
interface SearchEditorSearchOptions {
	/** How long it waits for another to take its place. */
	readonly delay?: number | undefined;
	/** Gives the results the keys. */
	readonly focusResults?: boolean | undefined;
	/** Puts the cursor at the start of the results and scrolls there; true by default. */
	readonly showStart?: boolean | undefined;
}

interface SearchEditorModelOptions {
	/** What the boxes of the Workspace's search editors held before. */
	readonly histories: SearchedBoxHistories;
	/** Holds the Workspace's file session while the editor is open. */
	readonly hold: FileSessionHold;
	/** The open tabs of the Workspace and their text, read as each search starts. */
	readonly openTexts: () => FileSearchOpenTexts;
	/** What the editor searches for as it opens. */
	readonly search: FileTabSearch;
	/** The words of its results, in the interface's language. */
	readonly texts: () => SearchEditorTexts;
}

interface SearchEditorRun {
	readonly config: FileTabSearch;
	readonly controller: AbortController;
}

interface SearchEditorRoot {
	/** Null while the Workspace has none. */
	readonly path: string | null;
	readonly rules: FilePathRules;
}

/** What a search found, before its results show. */
interface SearchEditorFound {
	readonly end: FileTextSearchEnd;
	readonly files: ReturnType<SearchEditorMatches['files']>;
	readonly limitHit: boolean;
	readonly root: SearchEditorRoot;
}

/** The most lines around each match that the backend reads. */
const MAXIMUM_CONTEXT_LINES = 100;
const PROGRESS_DELAY = 500;
/** The longest line VS Code's search editor shows whole. */
const PREVIEW_LENGTH = 1000;
const NOTHING_LEFT_OUT: FileTextSearchEnd = {
	limitHit: false,
	omittedLongLines: 0,
	symlinkLoops: [],
};

/**
 * One search editor, VS Code's: its boxes, the search that reads them, and the text its results show
 * as, which its tab's document holds and a `.code-search` file keeps below what was searched for. A
 * search reads the open tabs' text in memory first, as the Search view's does, and shows its results
 * once it has them all, unless the boxes have changed by then.
 */
export class SearchEditorModel {
	readonly histories: SearchedBoxHistories;
	readonly #hold: FileSessionHold;
	readonly #listeners = new Set<() => void>();
	readonly #openTexts: () => FileSearchOpenTexts;
	readonly #texts: () => SearchEditorTexts;
	readonly #unfollow: () => void;
	readonly #waiting = new Set<() => void>();
	/** The search that waits to start, and what tells its caller it never will. */
	#asked: { readonly drop: () => void; readonly timer: ReturnType<typeof setTimeout> } | null =
		null;
	#config: FileTabSearch;
	#disposed = false;
	/** Where the keys are to go once the editor shows. */
	#focus: { readonly select: boolean; readonly target: SearchEditorFocus } | null = null;
	#inResults = false;
	#results: FileTabSearchResults | null = null;
	#root: SearchEditorRoot | null = null;
	#run: SearchEditorRun | null = null;
	#searched: ReturnType<typeof setTimeout> | undefined;
	#shown: SearchEditorShown | null = null;
	#state: SearchEditorState;
	#unwatch: (() => void) | null = null;

	/** How a `.code-search` file keeps the search and its results, which alone its editor shows. */
	readonly codec: CodeEditorTextCodec = {
		decode: (text) => this.#read(text),
		encode: (text) => writeSearchEditorFile(this.#config, text),
	};

	constructor({ histories, hold, openTexts, search, texts }: SearchEditorModelOptions) {
		this.histories = histories;
		this.#config = search;
		this.#hold = hold;
		this.#openTexts = openTexts;
		this.#texts = texts;
		this.#state = {
			boxes: searchEditorBoxes(search),
			error: null,
			invalidRegex: searchRegexError(search),
			match: null,
			offersRun: false,
			omittedLongLines: 0,
			progress: false,
			symlinkLoops: [],
		};
		this.#unfollow = hold.session.subscribe((event) => this.#follow(event));
	}

	readonly getState = (): SearchEditorState => this.#state;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** What the last search searched for, or the file's, which its file keeps. */
	get searched(): FileTabSearch {
		return this.#config;
	}

	/** Whether the results had the keys last, rather than the boxes. */
	get inResults(): boolean {
		return this.#inResults;
	}

	/** The editor of its results; null while it does not show. */
	get results(): CodeEditorTextHandle | null {
		return this.#shown?.results ?? null;
	}

	/** Takes the text of its results, whose matches stay marked where they were in the one it had. */
	attach(results: FileTabSearchResults): void {
		if (this.#disposed) return;
		const marks = this.#results?.marked() ?? [];
		this.#unwatch?.();
		this.#results = results;
		let ready = false;
		const watch = (): void => {
			if (ready || results.document.getState().kind === 'loading') return;
			ready = true;
			if (marks.length > 0) results.mark(marks);
			this.#offerRun();
			this.#wake();
		};
		this.#unwatch = results.document.subscribe(watch);
		watch();
	}

	/** The editor shows, or a part of it came or went; null as it goes. */
	show(shown: SearchEditorShown | null): void {
		const first = this.#shown === null;
		this.#shown = shown;
		if (shown === null) return;
		if (first) this.#offerRun();
		this.#moveFocus();
	}

	/** Hears whether the keys went to the results or to the boxes. */
	focused(inResults: boolean): void {
		this.#inResults = inResults;
	}

	/** Moves the keys once the editor shows; `select` selects the box's text, so typing replaces it. */
	focus(target: SearchEditorFocus, select: boolean): void {
		if (this.#disposed) return;
		this.#focus = { select, target };
		this.#inResults = target === 'results';
		if (target === 'excludes' || target === 'includes') this.update({ showDetails: true });
		this.#moveFocus();
	}

	/** The boxes changed, which searches only as `search` then asks. */
	update(change: Partial<SearchEditorBoxes>): void {
		const boxes = { ...this.#state.boxes, ...change };
		this.#publish({ boxes, invalidRegex: searchRegexError(boxes) });
	}

	/** The search box's text was typed, which searches after VS Code's delay. */
	typePattern(pattern: string): void {
		this.update({ pattern });
		const delay = typedPatternDelay(this.#state.boxes);
		if (delay !== null) void this.search({ delay });
	}

	/** Turns one of the search box's toggles over, or on or off, and searches at once. */
	toggle(
		option: 'caseSensitive' | 'regex' | 'showContext' | 'wholeWord',
		pressed = !this.#state.boxes[option],
	): void {
		this.update({ [option]: pressed });
		void this.search({ showStart: false });
	}

	/** The context lines box was typed in, which turns context lines on unless it says none. */
	typeContextLines(contextLines: string): void {
		this.update({
			contextLines: contextLines.includes('-') ? '0' : contextLines,
			...(contextLines === '0' ? {} : { showContext: true }),
		});
		void this.search({ showStart: false });
	}

	/** Shows one line more around each match, or one less. */
	addContextLines(count: -1 | 1): void {
		const lines = Math.max(Number(this.#state.boxes.contextLines) + count, 0);
		this.update({ contextLines: String(lines), showContext: lines !== 0 });
		void this.search({ showStart: false });
	}

	/**
	 * Searches for what the boxes hold, in place of any search that waits or runs. Nothing searches
	 * for an empty box, which leaves the results, or for a regular expression that cannot be read.
	 */
	async search({
		delay = 0,
		focusResults = false,
		showStart = true,
	}: SearchEditorSearchOptions = {}): Promise<void> {
		if (this.#disposed || this.#state.invalidRegex !== null) return;
		this.#dropAsked();
		if (delay > 0 && !(await this.#wait(delay))) return;
		if (!(await this.#search())) return;
		if (showStart) this.results?.searchResults?.showStart();
		if (focusResults) this.focus('results', false);
	}

	/** Moves the results' selection to the next or previous match, with the keys. */
	goToMatch(direction: 'next' | 'previous'): void {
		const match = this.results?.searchResults?.goTo(direction) ?? null;
		if (match !== null) this.#publish({ match });
	}

	/**
	 * The file that a place in the results shows, and where in it, by its 1-based line and column; the
	 * place is null where the line only names the file. Null for a place that shows none.
	 */
	target(place: CodeEditorTextPlace): {
		readonly place: CodeEditorTextPlace | null;
		readonly resource: FileResource;
	} | null {
		const results = this.results?.searchResults ?? null;
		if (results === null || this.#root === null) return null;
		const { path: root, rules } = this.#root;
		const found = searchEditorTarget((line) => results.line(line), place);
		if (found === null) return null;
		const isNewFile = this.#openTexts().newFiles().has(found.label);
		const path = isNewFile ? found.label : searchEditorPath(found.label, root, rules);
		if (path === null) return null;
		return {
			place:
				found.place === null
					? null
					: { column: found.place.column + 1, line: found.place.line + 1 },
			resource: { key: filePathKey(path, rules), path },
		};
	}

	/** Stops searching, and lets go of the session and the results. */
	dispose(): void {
		if (this.#disposed) return;
		this.#disposed = true;
		clearTimeout(this.#searched);
		this.#dropAsked();
		this.#stop();
		this.#unwatch?.();
		this.#unwatch = null;
		this.#unfollow();
		this.#results = null;
		this.#shown = null;
		this.#hold.release();
		this.#listeners.clear();
	}

	#follow(event: FileRootEvent): void {
		if (event.kind === 'gap') return;
		const rules = event.kind === 'snapshot' ? event.rules : this.#root?.rules;
		const { root } = event;
		if (root === null || rules === undefined) return;
		this.#root = { path: root.state === 'none' ? null : root.path, rules };
		this.#wake();
	}

	/** Takes what a file's text says was searched for, unless a search is on, and gives its results. */
	#read(text: string): string {
		// A new editor's text is empty, and its search stays as it opened.
		if (text === '') return '';
		const { config, results } = readSearchEditorFile(text);
		const { showDetails } = this.#config;
		const changed = !sameSearchEditorConfig({ ...config, showDetails }, this.#config);
		if (changed && this.#run === null && this.#asked === null) {
			this.#config = config;
			this.update(searchEditorBoxes(config, this.#state.boxes.contextLines));
		}
		return results;
	}

	/** Offers Run Search where the results show empty below a search, as they came back. */
	#offerRun(): void {
		const state = this.#results?.document.getState();
		const idle = this.#run === null && this.#asked === null;
		this.#publish({
			offersRun:
				idle &&
				this.#shown !== null &&
				state?.kind === 'text' &&
				state.model.getValue() === '' &&
				this.#config.pattern !== '',
		});
	}

	#moveFocus(): void {
		const focus = this.#focus;
		if (focus === null || this.#shown === null) return;
		if (focus.target === 'results') {
			if (this.#shown.results === null) return;
			this.#shown.results.focus();
		} else {
			const box = this.#shown.box(focus.target);
			if (box === null) return;
			box.focus({ preventScroll: true });
			if (focus.select) box.select();
		}
		this.#focus = null;
	}

	/** Waits for a search's delay, and answers whether it starts then. */
	#wait(delay: number): Promise<boolean> {
		return new Promise((resolve) => {
			const timer = setTimeout(() => {
				this.#asked = null;
				resolve(true);
			}, delay);
			this.#asked = { drop: () => resolve(false), timer };
		});
	}

	#dropAsked(): void {
		if (this.#asked === null) return;
		clearTimeout(this.#asked.timer);
		this.#asked.drop();
		this.#asked = null;
	}

	#stop(): void {
		this.#run?.controller.abort();
		this.#run = null;
		this.#wake();
	}

	#wake(): void {
		const waiting = [...this.#waiting];
		this.#waiting.clear();
		for (const wake of waiting) wake();
	}

	/** Waits until `ready` answers something, and answers it; null once the run is over. */
	async #until<Value>(run: SearchEditorRun, ready: () => Value | null): Promise<Value | null> {
		for (;;) {
			if (this.#run !== run) return null;
			const value = ready();
			if (value !== null) return value;
			await new Promise<void>((resolve) => {
				this.#waiting.add(resolve);
			});
		}
	}

	/** Runs one search, and answers whether its results show. */
	async #search(): Promise<boolean> {
		this.#stop();
		clearTimeout(this.#searched);
		this.#searched = setTimeout(() => {
			addSearched(this.histories, this.#state.boxes);
		}, SEARCH_HISTORY_DELAY);
		this.#publish({ offersRun: false, progress: false });
		const config = searchEditorConfig(this.#state.boxes);
		if (this.#disposed || config.pattern === '') return false;
		const run: SearchEditorRun = { config, controller: new AbortController() };
		this.#run = run;
		this.#config = config;
		this.#results?.searched(config);
		this.#publish({ error: null, match: null, omittedLongLines: 0, symlinkLoops: [] });
		const progress = setTimeout(() => {
			if (this.#run === run) this.#publish({ progress: true });
		}, PROGRESS_DELAY);
		try {
			const found = await this.#find(run);
			return found !== null && (await this.#showResults(run, found));
		} finally {
			clearTimeout(progress);
			if (this.#run === run) {
				this.#run = null;
				this.#publish({ progress: false });
			}
		}
	}

	/** What one search finds; null once another has taken its place, or where it failed. */
	async #find(run: SearchEditorRun): Promise<SearchEditorFound | null> {
		const root = await this.#until(run, () => this.#root);
		if (root === null) return null;
		const { path, rules } = root;
		const openTexts = this.#openTexts();
		const only = run.config.only === 'open-editors' ? openTexts.files() : null;
		const plan = planTextSearch(run.config, path ?? '', rules, only);
		const query: FileTextQuery = {
			...plan.query,
			context: Math.min(run.config.contextLines, MAXIMUM_CONTEXT_LINES),
			folders: path === null ? [] : plan.query.folders,
			preview: { charsPerLine: PREVIEW_LENGTH, matchLines: 1 },
		};
		const matches = new SearchEditorMatches(rules);
		const open = searchOpenTexts(openTexts.list(), query, plan.admits, rules);
		matches.add(open.files);
		let end = NOTHING_LEFT_OUT;
		if (query.folders.length > 0) {
			const ended = await this.#hold.session.search.text(
				query,
				(files) =>
					matches.add(files.filter((file) => !open.keys.has(filePathKey(file.path, rules)))),
				run.controller.signal,
			);
			if (this.#run !== run) return null;
			if (ended.kind === 'error') {
				if (ended.error.code !== 'cancelled') this.#publish({ error: ended.error });
				return null;
			}
			end = ended.value;
		}
		return {
			end,
			files: matches.files(query.folders.map((folder) => folder.path)),
			limitHit: open.limitHit || end.limitHit,
			root,
		};
	}

	/** Shows what a search found once its text is there, unless the boxes ask for another search. */
	async #showResults(
		run: SearchEditorRun,
		{ end, files, limitHit, root }: SearchEditorFound,
	): Promise<boolean> {
		const results = await this.#until(run, () =>
			this.#results?.document.getState().kind === 'loading' ? null : this.#results,
		);
		if (results?.document.getState().kind !== 'text') return false;
		if (!sameSearchEditorConfig(run.config, searchEditorConfig(this.#state.boxes))) return false;
		const { ranges, text } = searchEditorResults(files, {
			label: (path) => searchEditorLabel(path, root.path, root.rules),
			limitHit,
			texts: this.#texts(),
		});
		// A new editor's results hold no edits, and a file's are unsaved until Save writes them.
		results.document.accept(text, results.document.untitled);
		results.mark(ranges);
		this.#publish({ omittedLongLines: end.omittedLongLines, symlinkLoops: end.symlinkLoops });
		return true;
	}

	#publish(change: Partial<SearchEditorState>): void {
		if (this.#disposed) return;
		this.#state = { ...this.#state, ...change };
		for (const listener of this.#listeners) listener();
	}
}
