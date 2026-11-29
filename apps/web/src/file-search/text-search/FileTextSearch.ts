import {
	filePathKey,
	isFilePathWithin,
	type FileError,
	type FilePathRules,
	type FileRoot,
	type FileResult,
	type FileRootEvent,
	type FileTextFile,
	type FileTextSearchEnd,
	type FileTextSpan,
	type FileWorkspaceSession,
} from '../../file-session';
import {
	compareSearchPaths,
	planTextSearch,
	searchRegexError,
	textSearchRowPreview,
	type TextSearchInput,
	type TextSearchRowPreview,
} from '../model';
import { searchOpenTexts, type FileSearchOpenText } from './searchOpenTexts';

/** One result row: a range a file matched, and the text its row shows. */
export interface TextSearchMatchRow {
	/** Unique within its file. */
	readonly key: string;
	/** The whole line the row shows part of, which its accessible name quotes. */
	readonly line: string;
	readonly preview: TextSearchRowPreview;
	/** Where the match lies in the file: 0-based lines and UTF-16 columns, the end exclusive. */
	readonly range: FileTextSpan;
}

export interface TextSearchFileResult {
	readonly key: string;
	readonly matches: readonly TextSearchMatchRow[];
	readonly path: string;
}

/** The files found in one place: a folder the search searched, or open files outside them. */
export interface TextSearchGroup {
	readonly files: readonly TextSearchFileResult[];
	/** The folder searched; null for VS Code's Other files, the open files outside every folder. */
	readonly folder: string | null;
}

/** How a change of the Search view's boxes asks to search, as VS Code's view triggers its query. */
export type TextSearchTrigger =
	/** Typed into files to include or exclude: after 300 ms. */
	| 'globs-typed'
	/** Enter, a toggle or a link: at once. */
	| 'now'
	/** Typed into the search box: after 300 ms, longer for a regular expression that matches much. */
	| 'pattern-typed';

/**
 * Where the last search stands: none asked, as while the search box is empty; running; ended with
 * every result; cancelled before it ended, as Escape or Cancel Search does; or failed.
 */
type TextSearchPhase = 'cancelled' | 'complete' | 'failed' | 'idle' | 'searching';

/** What the Search view shows. */
export interface TextSearchState {
	/** Why the last search failed; null unless its phase is `failed`. */
	readonly error: FileError | null;
	readonly fileCount: number;
	/** The places the results lie in, each with files, in the order VS Code lists them. */
	readonly groups: readonly TextSearchGroup[];
	readonly input: TextSearchInput;
	/** Why the search box's regular expression cannot be read; null while it can. */
	readonly invalidRegex: string | null;
	/** The search stopped at the most results it takes. */
	readonly limitHit: boolean;
	/** Matched lines left out because they were too long to carry. */
	readonly omittedLongLines: number;
	readonly phase: TextSearchPhase;
	/** Whether the progress bar shows: at once for a search asked at once, after 300 ms for one typed. */
	readonly progress: boolean;
	readonly resultCount: number;
	/** The root the last search searched, which the results' paths are told relative to. */
	readonly root: string | null;
	/** The boxes as the last search read them, which its messages quote. */
	readonly searched: TextSearchInput | null;
	/** Changes as each search starts, so the results lose their focus and selection. */
	readonly serial: number;
	/** The search has run for 2 seconds, when VS Code offers Cancel Search in place of Refresh. */
	readonly slow: boolean;
	/** Folders searched again without following links, which formed too many loops in them. */
	readonly symlinkLoops: readonly string[];
}

export interface FileTextSearchOptions {
	/** The boxes as the view opens with them. */
	readonly input: TextSearchInput;
	/** The open tabs' text of the session's Workspace, read as each search starts. */
	readonly openTexts: () => readonly FileSearchOpenText[];
	readonly session: FileWorkspaceSession;
	/** Whether the view shows as the search starts. */
	readonly shown: boolean;
}

/** One search, from its start to its end. */
interface TextSearchRun {
	readonly controller: AbortController;
	/** By file key, with the index of the folder each lies in, or -1 for none. */
	readonly files: Map<string, { readonly file: TextSearchFileResult; readonly group: number }>;
	readonly folders: readonly string[];
	/** Files the open tabs answered for, whose results from the disk are dropped. */
	readonly openKeys: ReadonlySet<string>;
	/** Files the backend found while the stream delay holds them back. */
	readonly queue: FileTextFile[];
	readonly rules: FilePathRules;
	readonly timers: ReturnType<typeof setTimeout>[];
	/** Results arrived since the view last showed them. */
	changed: boolean;
	limitHit: boolean;
	/** The previous search's results still show, until this one adds its first or ends. */
	past: boolean;
	streaming: boolean;
}

/** How a search ended: with what the backend answered, or cancelled by the person. */
type TextSearchEnding = FileResult<FileTextSearchEnd> | { readonly kind: 'cancelled' };

/** VS Code's `search.searchOnTypeDebouncePeriod`. */
const TYPING_DELAY = 300;
const PROGRESS_DELAY = 300;
const SLOW_DELAY = 2000;
/** How long the backend's results wait, so open tabs' alone do not flash first. */
const STREAM_DELAY = 150;
/** How often a running search shows what arrived. */
const REFRESH_INTERVAL = 80;
/** How long the root stays put before the search follows it. */
const ROOT_SETTLE = 500;

/** The text VS Code's search box matches a regular expression against to tell how much it matches. */
const MATCHINESS_SAMPLE = [
	'',
	'~!@#$%^&*()_+',
	'`1234567890-=',
	'qwertyuiop[]\\',
	'QWERTYUIOP{}|',
	"asdfghjkl;'",
	'ASDFGHJKL:"',
	'zxcvbnm,./',
	'ZXCVBNM<>? ',
].join(`\n${'\t'.repeat(8)}`);

const NO_RESULTS: Pick<TextSearchState, 'fileCount' | 'groups' | 'resultCount'> = {
	fileCount: 0,
	groups: [],
	resultCount: 0,
};

/** VS Code's delay before a typed regular expression searches, longer the more it would match. */
function typedPatternDelay(input: TextSearchInput): number | null {
	if (!input.regex) return TYPING_DELAY;
	let matches: number;
	try {
		matches = [...MATCHINESS_SAMPLE.matchAll(new RegExp(input.pattern, 'gu'))].length;
	} catch {
		return null;
	}
	if (matches < 50) return TYPING_DELAY;
	return TYPING_DELAY * (matches < 100 ? 5 : 10);
}

function sameRoot(one: FileRoot | null, other: FileRoot): boolean {
	if (one === null || one.state !== other.state) return false;
	return one.state === 'none' || other.state === 'none' || one.path === other.path;
}

function rootPath(root: FileRoot | null): string | null {
	return root === null || root.state === 'none' ? null : root.path;
}

/** A file's results as its rows show them, one row for each range, each range once. */
function resultOf(file: FileTextFile, rules: FilePathRules): TextSearchFileResult {
	const rows = new Map<string, TextSearchMatchRow>();
	for (const match of file.matches) {
		const lines = match.preview.split('\n');
		for (const range of match.ranges) {
			const key = range.source.join(':');
			if (rows.has(key)) continue;
			rows.set(key, {
				key,
				line: lines[range.preview[0]] ?? '',
				preview: textSearchRowPreview(lines, range),
				range: range.source,
			});
		}
	}
	return { key: filePathKey(file.path, rules), matches: [...rows.values()], path: file.path };
}

/** One file's results from two batches, in the order they came, each row once. */
function joined(earlier: TextSearchFileResult, later: TextSearchFileResult): TextSearchFileResult {
	const keys = new Set(earlier.matches.map((row) => row.key));
	return {
		...earlier,
		matches: [...earlier.matches, ...later.matches.filter((row) => !keys.has(row.key))],
	};
}

/**
 * The File Bar's text search of one Workspace, VS Code's Search view model: each search reads the
 * boxes, searches the open tabs' text in memory first, unsaved edits included, and streams the
 * backend's results for the other files, dropping those for files the tabs answered for. It
 * searches as VS Code's view triggers it, keeps the previous results until the next search adds its
 * first, shows what arrived every 80 ms, and searches again when the root moves, at once while the
 * view shows and once it shows otherwise.
 */
export class FileTextSearch {
	readonly #listeners = new Set<() => void>();
	readonly #openTexts: () => readonly FileSearchOpenText[];
	readonly #session: FileWorkspaceSession;
	readonly #unsubscribe: () => void;
	#asked: ReturnType<typeof setTimeout> | null = null;
	#disposed = false;
	#rerunWhenShown = false;
	#root: FileRoot | null = null;
	#rootSettling: ReturnType<typeof setTimeout> | null = null;
	#rules: FilePathRules | null = null;
	#run: TextSearchRun | null = null;
	/** The root the last search searched; undefined before the first. */
	#searchedRoot: string | null | undefined = undefined;
	#shown: boolean;
	#state: TextSearchState;
	/** A search asked before the root came, and whether it was typed. */
	#waiting: { readonly typed: boolean } | null = null;

	constructor(options: FileTextSearchOptions) {
		this.#openTexts = options.openTexts;
		this.#session = options.session;
		this.#shown = options.shown;
		this.#state = {
			...NO_RESULTS,
			error: null,
			input: options.input,
			invalidRegex: searchRegexError(options.input),
			limitHit: false,
			omittedLongLines: 0,
			phase: 'idle',
			progress: false,
			root: null,
			searched: null,
			serial: 0,
			slow: false,
			symlinkLoops: [],
		};
		this.#unsubscribe = options.session.subscribe((event) => this.#follow(event));
		// The boxes it opens with search as they did when the view last showed them.
		if (options.input.pattern !== '') this.#search(false);
	}

	get state(): TextSearchState {
		return this.#state;
	}

	/** The Workspace's path rules, once its root stream has told them. */
	get rules(): FilePathRules | null {
		return this.#rules;
	}

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** The boxes changed; `trigger` says when they search. */
	update(input: TextSearchInput, trigger: TextSearchTrigger): void {
		if (this.#disposed) return;
		this.#publish({ ...this.#state, input, invalidRegex: searchRegexError(input) });
		this.#ask(trigger);
	}

	/** Searches again with the boxes as they are, as Refresh and Search again do. */
	refresh(): void {
		if (!this.#disposed) this.#ask('now');
	}

	/**
	 * Cancels the running search, as Escape and Cancel Search do, and answers whether one ran; what
	 * it found stays.
	 */
	cancel(): boolean {
		const run = this.#run;
		if (run === null) return false;
		this.#end(run, { kind: 'cancelled' });
		return true;
	}

	/**
	 * Clears the results and the search box, as VS Code's Clear Search Results does; with the box
	 * already empty, the include and exclude boxes too.
	 */
	clear(): void {
		if (this.#disposed) return;
		const { input } = this.#state;
		this.#clearResults(
			input.pattern === '' ? { ...input, excludes: '', includes: '' } : { ...input, pattern: '' },
		);
	}

	/** The view showed or hid; one shown again searches if the root moved while it was hidden. */
	setShown(shown: boolean): void {
		if (this.#shown === shown) return;
		this.#shown = shown;
		if (!shown || !this.#rerunWhenShown) return;
		this.#rerunWhenShown = false;
		this.#search(false);
	}

	/** Stops searching and following the root. */
	dispose(): void {
		this.#disposed = true;
		this.#unsubscribe();
		this.#cancelAsked();
		if (this.#rootSettling !== null) clearTimeout(this.#rootSettling);
		this.#stop();
		this.#listeners.clear();
	}

	#ask(trigger: TextSearchTrigger): void {
		this.#cancelAsked();
		const { input } = this.#state;
		let delay: number | null = 0;
		if (trigger === 'globs-typed') delay = TYPING_DELAY;
		else if (trigger === 'pattern-typed') delay = typedPatternDelay(input);
		if (delay === null) return;
		const typed = trigger !== 'now';
		if (delay === 0) {
			this.#search(typed);
			return;
		}
		this.#asked = setTimeout(() => {
			this.#asked = null;
			this.#search(typed);
		}, delay);
	}

	#cancelAsked(): void {
		if (this.#asked === null) return;
		clearTimeout(this.#asked);
		this.#asked = null;
	}

	#follow(event: FileRootEvent): void {
		if (event.kind === 'gap') return;
		if (event.kind === 'snapshot') this.#rules = event.rules;
		const root = event.root;
		if (root === null || sameRoot(this.#root, root)) return;
		const first = this.#root === null;
		this.#root = root;
		if (first) {
			const waiting = this.#waiting;
			this.#waiting = null;
			if (waiting !== null) this.#search(waiting.typed);
			return;
		}
		// The root settles before the search follows it; a root that comes back changes nothing.
		if (this.#rootSettling !== null) clearTimeout(this.#rootSettling);
		this.#rootSettling = setTimeout(() => {
			this.#rootSettling = null;
			this.#followRoot();
		}, ROOT_SETTLE);
	}

	#followRoot(): void {
		const searched = this.#searchedRoot;
		if (this.#state.input.pattern === '' || searched === undefined) return;
		if (searched === rootPath(this.#root)) return;
		if (this.#shown) {
			this.#search(false);
			return;
		}
		// A hidden view drops the search for the old root without saying it was cancelled.
		this.#stop();
		this.#rerunWhenShown = true;
	}

	#search(typed: boolean): void {
		if (this.#disposed) return;
		const { input } = this.#state;
		const rules = this.#rules;
		if (input.pattern === '') {
			this.#clearResults(input);
			return;
		}
		if (searchRegexError(input) !== null) return;
		if (rules === null || this.#root === null) {
			this.#waiting = { typed };
			return;
		}
		this.#stop();
		const root = rootPath(this.#root);
		this.#searchedRoot = root;
		this.#rerunWhenShown = false;
		const plan = planTextSearch(input, root ?? '', rules);
		const query = root === null ? { ...plan.query, folders: [] } : plan.query;
		const open = searchOpenTexts(this.#openTexts(), query, plan.admits, rules);
		const run: TextSearchRun = {
			changed: false,
			controller: new AbortController(),
			files: new Map(),
			folders: query.folders.map(({ path }) => path),
			limitHit: open.limitHit,
			openKeys: open.keys,
			past: true,
			queue: [],
			rules,
			streaming: false,
			timers: [],
		};
		this.#run = run;
		this.#add(run, open.files);
		this.#publish({
			...this.#state,
			...(run.past ? {} : this.#results(run)),
			error: null,
			limitHit: false,
			omittedLongLines: 0,
			phase: 'searching',
			progress: !typed,
			root,
			searched: input,
			serial: this.#state.serial + 1,
			slow: false,
			symlinkLoops: [],
		});
		run.changed = false;
		const later = (milliseconds: number, task: () => void): void => {
			run.timers.push(
				setTimeout(() => {
					if (this.#run === run) task();
				}, milliseconds),
			);
		};
		if (typed) later(PROGRESS_DELAY, () => this.#publish({ ...this.#state, progress: true }));
		later(SLOW_DELAY, () => this.#publish({ ...this.#state, slow: true }));
		later(STREAM_DELAY, () => {
			run.streaming = true;
			this.#add(run, run.queue.splice(0));
		});
		const refresh = (): void => {
			later(REFRESH_INTERVAL, () => {
				if (run.changed) this.#show(run);
				refresh();
			});
		};
		refresh();
		if (query.folders.length === 0) {
			this.#end(run, {
				kind: 'ok',
				value: { limitHit: false, omittedLongLines: 0, symlinkLoops: [] },
			});
			return;
		}
		void this.#session.search
			.text(
				query,
				(files) => {
					if (this.#run !== run) return;
					const found = files.filter(
						(file) => !run.openKeys.has(filePathKey(file.path, run.rules)),
					);
					if (run.streaming) this.#add(run, found);
					else run.queue.push(...found);
				},
				run.controller.signal,
			)
			.then((ended) => {
				if (this.#run === run) this.#end(run, ended);
			});
	}

	/** Adds files the search found, the first of them putting the previous results away. */
	#add(run: TextSearchRun, files: readonly FileTextFile[]): void {
		if (files.length === 0) return;
		run.past = false;
		run.changed = true;
		for (const found of files) {
			const file = resultOf(found, run.rules);
			if (file.matches.length === 0) continue;
			const group = run.folders.findIndex(
				(folder) => file.path === folder || isFilePathWithin(file.path, folder, run.rules),
			);
			// A file's matches can come in more than one batch, which join as VS Code's results do.
			const earlier = run.files.get(file.key)?.file;
			run.files.set(file.key, {
				file: earlier === undefined ? file : joined(earlier, file),
				group,
			});
		}
	}

	#results(run: TextSearchRun): Pick<TextSearchState, 'fileCount' | 'groups' | 'resultCount'> {
		const byGroup = new Map<number, TextSearchFileResult[]>();
		let resultCount = 0;
		for (const { file, group } of run.files.values()) {
			let files = byGroup.get(group);
			if (files === undefined) {
				files = [];
				byGroup.set(group, files);
			}
			files.push(file);
			resultCount += file.matches.length;
		}
		const groups: TextSearchGroup[] = [];
		for (const [index, folder] of [...run.folders.entries(), [-1, null] as const]) {
			const files = byGroup.get(index);
			if (files === undefined) continue;
			files.sort((one, other) => compareSearchPaths(one.path, other.path, run.rules.separator));
			groups.push({ files, folder });
		}
		return { fileCount: run.files.size, groups, resultCount };
	}

	#show(run: TextSearchRun): void {
		run.changed = false;
		this.#publish({ ...this.#state, ...this.#results(run) });
	}

	#end(run: TextSearchRun, ended: TextSearchEnding): void {
		this.#stop();
		// What the stream delay held back joins, and puts away the previous results if nothing did.
		this.#add(run, run.queue.splice(0));
		const results = run.past ? { ...NO_RESULTS } : this.#results(run);
		const base = { ...this.#state, ...results, progress: false, slow: false };
		if (ended.kind === 'cancelled') {
			this.#publish({ ...base, error: null, limitHit: run.limitHit, phase: 'cancelled' });
			return;
		}
		if (ended.kind === 'error') {
			const cancelled = ended.error.code === 'cancelled';
			// A failed search shows no results, as VS Code's view clears them on an error.
			this.#publish({
				...base,
				...(cancelled ? {} : NO_RESULTS),
				error: cancelled ? null : ended.error,
				limitHit: run.limitHit,
				phase: cancelled ? 'cancelled' : 'failed',
			});
			return;
		}
		const end: FileTextSearchEnd = ended.value;
		this.#publish({
			...base,
			error: null,
			limitHit: run.limitHit || end.limitHit,
			omittedLongLines: end.omittedLongLines,
			phase: 'complete',
			symlinkLoops: end.symlinkLoops,
		});
	}

	/** Clears the results and stops searching, with the boxes as `input` holds them. */
	#clearResults(input: TextSearchInput): void {
		this.#cancelAsked();
		this.#stop();
		this.#publish({
			...this.#state,
			...NO_RESULTS,
			error: null,
			input,
			invalidRegex: searchRegexError(input),
			limitHit: false,
			omittedLongLines: 0,
			phase: 'idle',
			progress: false,
			searched: null,
			slow: false,
			symlinkLoops: [],
		});
	}

	/** Stops the running search, which leaves its results as they show. */
	#stop(): void {
		const run = this.#run;
		if (run === null) return;
		this.#run = null;
		run.controller.abort();
		for (const timer of run.timers) clearTimeout(timer);
	}

	#publish(state: TextSearchState): void {
		if (this.#disposed) return;
		this.#state = state;
		for (const listener of this.#listeners) listener();
	}
}
