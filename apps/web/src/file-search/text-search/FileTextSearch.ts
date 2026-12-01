import {
	filePathKey,
	isFilePathWithin,
	type FileError,
	type FilePathRules,
	type FileRoot,
	type FileResult,
	type FileRootEvent,
	type FileSessionHold,
	type FileTextFile,
	type FileTextQuery,
	type FileTextSearchEnd,
	type FileUndoStack,
	type FileWorkspaceSession,
} from '../../file-session';
import {
	compareSearchPaths,
	planTextSearch,
	searchRegexError,
	TextSearchReplacement,
	type TextSearchInput,
} from '../model';
import { replaceTextSearch } from './replaceTextSearch';
import { searchOpenTexts, type FileSearchOpenText } from './searchOpenTexts';
import { textSearchFiles } from './text-search-files';
import {
	joinedTextSearchResults,
	textSearchFileResult,
	type TextSearchFileResult,
	type TextSearchGroup,
	type TextSearchMatchRow,
	type TextSearchTarget,
} from './text-search-results';
import { TextSearchReplaceUndo, type TextSearchFileChange } from './TextSearchReplaceUndo';

/** The replace box, VS Code's replace input with Preserve Case, and whether Toggle Replace shows it. */
export interface TextSearchReplaceBox {
	readonly pattern: string;
	readonly preserveCase: boolean;
	readonly shown: boolean;
}

/** What a Replace All replaced, which the view says in place of its messages. */
interface TextSearchReplaced {
	readonly files: number;
	readonly occurrences: number;
	/** The replace box's text the replace used, which the message quotes. */
	readonly pattern: string;
}

/** How a replace ended. */
export interface TextSearchReplaceOutcome {
	/** The files that changed since the search, which kept what they hold and their results. */
	readonly changed: readonly string[];
	/** The files that could not be replaced in, with why, which keep their results. */
	readonly failed: readonly { readonly error: FileError; readonly path: string }[];
	/** How many files were replaced in. */
	readonly files: number;
	readonly occurrences: number;
}

/** Where a replace keeps its change for Undo: the Workspace's stack, and what holds its session. */
export interface TextSearchUndo {
	/** Holds the Workspace's file session, which an undo may need after this search went. */
	readonly hold: () => FileSessionHold | null;
	readonly stack: FileUndoStack;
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
	/**
	 * Rows were dismissed or replaced since the last search, after which VS Code's messages only count
	 * what is left.
	 */
	readonly amended: boolean;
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
	readonly replace: TextSearchReplaceBox;
	/** What the last Replace All replaced, until the next search or Clear; null otherwise. */
	readonly replaced: TextSearchReplaced | null;
	/**
	 * What replaces each match, read from the replace box for the search whose results show; null
	 * while the box is hidden or no search's results show.
	 */
	readonly replacement: TextSearchReplacement | null;
	/** A replace runs, beside which no other starts. */
	readonly replacing: boolean;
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
	/** The open tabs' text of the session's Workspace, read as each search and replace starts. */
	readonly openTexts: () => readonly FileSearchOpenText[];
	/** The replace box as the view opens with it. */
	readonly replace: TextSearchReplaceBox;
	readonly session: FileWorkspaceSession;
	/** Where a replace keeps its change; without it nothing replaces. */
	readonly undo: TextSearchUndo | null;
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
	readonly query: FileTextQuery;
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

/**
 * The File Bar's text search of one Workspace, VS Code's Search view model: each search reads the
 * boxes, searches the open tabs' text in memory first, unsaved edits included, and streams the
 * backend's results for the other files, dropping those for files the tabs answered for. It
 * searches as VS Code's view triggers it, keeps the previous results until the next search adds its
 * first, shows what arrived every 80 ms, and searches again when the root moves, at once while the
 * view shows and once it shows otherwise. It replaces as VS Code's Replace and Replace All do, and
 * keeps each replace's change on the Workspace's undo stack.
 */
export class FileTextSearch {
	readonly #listeners = new Set<() => void>();
	readonly #openTexts: () => readonly FileSearchOpenText[];
	readonly #session: FileWorkspaceSession;
	readonly #undo: TextSearchUndo | null;
	readonly #unsubscribe: () => void;
	#asked: ReturnType<typeof setTimeout> | null = null;
	#disposed = false;
	/** The replacement last read, kept while the box and the query it was read for stay. */
	#read: {
		readonly box: TextSearchReplaceBox;
		readonly query: FileTextQuery;
		readonly replacement: TextSearchReplacement | null;
	} | null = null;
	/** Ends the running replace's requests as the search goes. */
	#replacing: AbortController | null = null;
	/** The search waits for the view to show. */
	#rerunWhenShown: boolean;
	#root: FileRoot | null = null;
	#rootSettling: ReturnType<typeof setTimeout> | null = null;
	#rules: FilePathRules | null = null;
	#run: TextSearchRun | null = null;
	/** The root the last search searched; undefined before the first. */
	#searchedRoot: string | null | undefined = undefined;
	/** The query whose results show, which the replace box is read for; null for none. */
	#shownQuery: FileTextQuery | null = null;
	#shown = false;
	#state: TextSearchState;
	/** A search asked before the root came, and whether it was typed. */
	#waiting: { readonly typed: boolean } | null = null;

	constructor(options: FileTextSearchOptions) {
		this.#openTexts = options.openTexts;
		this.#session = options.session;
		this.#undo = options.session.capabilities.has('files-edit') ? options.undo : null;
		this.#state = {
			...NO_RESULTS,
			amended: false,
			error: null,
			input: options.input,
			invalidRegex: searchRegexError(options.input),
			limitHit: false,
			omittedLongLines: 0,
			phase: 'idle',
			progress: false,
			replace: options.replace,
			replaced: null,
			replacement: null,
			replacing: false,
			root: null,
			searched: null,
			serial: 0,
			slow: false,
			symlinkLoops: [],
		};
		// The boxes it opens with search as the view first shows it, as they did when it last did.
		this.#rerunWhenShown = options.input.pattern !== '';
		this.#unsubscribe = options.session.subscribe((event) => this.#follow(event));
	}

	get state(): TextSearchState {
		return this.#state;
	}

	/** The Workspace's path rules, once its root stream has told them. */
	get rules(): FilePathRules | null {
		return this.#rules;
	}

	/** Whether the search replaces, which writing the Workspace's files allows. */
	get replaces(): boolean {
		return this.#undo !== null;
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

	/** The replace box changed, which changes what the results show they would become. */
	setReplace(replace: TextSearchReplaceBox): void {
		if (!this.#disposed) this.#publish({ ...this.#state, replace });
	}

	/**
	 * Replaces the matches of `targets`, or with `all` of every result, as VS Code's Replace and
	 * Replace All do: each file whose text still holds what the search found there, which a running
	 * search stops for, an open tab's in its model, which it then saves, and another file's on the
	 * disk. The change goes on the Workspace's undo stack as one element called `label`. What was
	 * replaced leaves the results, and a file replaced in part keeps the rows left, where the
	 * replacements moved them; a Replace All says what it replaced. Answers null when nothing could
	 * start: the box hidden, no results, another replace running, or no files to write.
	 */
	async replace(
		targets: readonly TextSearchTarget[] | 'all',
		label: string,
	): Promise<TextSearchReplaceOutcome | null> {
		const state = this.#state;
		const { replacement } = state;
		const { pattern } = state.replace;
		const query = this.#shownQuery;
		const rules = this.#rules;
		const undo = this.#undo;
		if (
			this.#disposed ||
			state.replacing ||
			replacement === null ||
			query === null ||
			rules === null ||
			undo === null
		) {
			return null;
		}
		const chosen =
			targets === 'all'
				? state.groups.flatMap(({ files }) => files.map((file) => ({ file, rows: null })))
				: targets;
		if (chosen.length === 0) return null;
		const run = this.#run;
		if (run !== null) this.#end(run, { kind: 'cancelled' });
		const controller = new AbortController();
		this.#replacing = controller;
		const { serial } = this.#state;
		this.#publish({ ...this.#state, replacing: true });
		const results = await replaceTextSearch({
			files: textSearchFiles(this.#session.content, this.#session.remote),
			openTexts: this.#openTexts(),
			query,
			replacement,
			rules,
			signal: controller.signal,
			targets: chosen,
		});
		if (this.#replacing === controller) this.#replacing = null;
		const changes: TextSearchFileChange[] = [];
		const changed: string[] = [];
		const failed: { readonly error: FileError; readonly path: string }[] = [];
		const kept = new Map<string, readonly TextSearchMatchRow[]>();
		let occurrences = 0;
		for (const result of results) {
			if (result.kind === 'changed') changed.push(result.path);
			else if (result.kind === 'failed') failed.push({ error: result.error, path: result.path });
			else {
				changes.push(result.change);
				kept.set(result.change.key, result.rows);
				occurrences += result.occurrences;
			}
		}
		// The files changed whether or not the view still shows, so their change is kept either way.
		if (changes.length > 0) {
			undo.stack.push(
				new TextSearchReplaceUndo({
					changes,
					hold: undo.hold,
					label,
					openTexts: this.#openTexts,
					rules,
				}),
			);
		}
		const outcome: TextSearchReplaceOutcome = {
			changed,
			failed,
			files: changes.length,
			occurrences,
		};
		if (this.#disposed) return outcome;
		// A search that started meanwhile shows results the replace never read.
		const current = this.#state;
		const same = current.serial === serial;
		this.#publish({
			...current,
			...(same ? this.#kept(kept) : {}),
			amended: current.amended || (same && changes.length > 0),
			// What an earlier Replace All replaced is no longer what the results show.
			replaced:
				same && targets === 'all' && changes.length > 0
					? { files: changes.length, occurrences, pattern }
					: null,
			replacing: false,
		});
		return outcome;
	}

	/**
	 * Takes rows out of the results, as VS Code's Dismiss does. A running search goes on, and what it
	 * finds later joins, in a dismissed file too.
	 */
	dismiss(targets: readonly TextSearchTarget[]): void {
		if (this.#disposed || targets.length === 0) return;
		const dropped = new Map(
			targets.map(({ file, rows }) => [
				file.key,
				rows === null ? null : new Set(rows.map((row) => row.key)),
			]),
		);
		const left = (file: TextSearchFileResult): readonly TextSearchMatchRow[] => {
			const rows = dropped.get(file.key);
			if (rows === undefined) return file.matches;
			return rows === null ? [] : file.matches.filter((row) => !rows.has(row.key));
		};
		const found = this.#run?.files;
		for (const key of dropped.keys()) {
			const entry = found?.get(key);
			if (found === undefined || entry === undefined) continue;
			const matches = left(entry.file);
			if (matches.length === 0) found.delete(key);
			else found.set(key, { ...entry, file: { ...entry.file, matches } });
		}
		const kept = new Map(
			this.#state.groups
				.flatMap(({ files }) => files)
				.filter((file) => dropped.has(file.key))
				.map((file) => [file.key, left(file)]),
		);
		this.#publish({
			...this.#state,
			...this.#kept(kept),
			amended: true,
			replaced: null,
		});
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

	/**
	 * The view showed or hid. It starts hidden, and once it shows it searches for the boxes it opened
	 * with, or if the root moved while it was hidden.
	 */
	setShown(shown: boolean): void {
		if (this.#shown === shown) return;
		this.#shown = shown;
		if (!shown || !this.#rerunWhenShown) return;
		this.#rerunWhenShown = false;
		this.#search(false);
	}

	/** Stops searching, replacing and following the root. */
	dispose(): void {
		this.#disposed = true;
		this.#unsubscribe();
		this.#cancelAsked();
		if (this.#rootSettling !== null) clearTimeout(this.#rootSettling);
		this.#stop();
		this.#replacing?.abort();
		this.#listeners.clear();
	}

	#ask(trigger: TextSearchTrigger): void {
		this.#cancelAsked();
		const { input } = this.#state;
		let delay: number | null = 0;
		if (trigger === 'globs-typed') delay = TYPING_DELAY;
		else if (trigger === 'pattern-typed') delay = typedPatternDelay(input);
		if (delay === null) return;
		this.#rerunWhenShown = false;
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
			query,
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
			amended: false,
			error: null,
			limitHit: false,
			omittedLongLines: 0,
			phase: 'searching',
			progress: !typed,
			replaced: null,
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
		this.#shownQuery = run.query;
		for (const found of files) {
			const file = textSearchFileResult(found, run.rules);
			if (file.matches.length === 0) continue;
			const group = run.folders.findIndex(
				(folder) => file.path === folder || isFilePathWithin(file.path, folder, run.rules),
			);
			// A file's matches can come in more than one batch, which join as VS Code's results do.
			const earlier = run.files.get(file.key)?.file;
			run.files.set(file.key, {
				file: earlier === undefined ? file : joinedTextSearchResults(earlier, file),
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
		this.#shownQuery = run.query;
		const results = run.past ? { ...NO_RESULTS } : this.#results(run);
		const base = { ...this.#state, ...results, amended: false, progress: false, slow: false };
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
		this.#shownQuery = null;
		this.#publish({
			...this.#state,
			...NO_RESULTS,
			amended: false,
			error: null,
			input,
			invalidRegex: searchRegexError(input),
			limitHit: false,
			omittedLongLines: 0,
			phase: 'idle',
			progress: false,
			replaced: null,
			searched: null,
			slow: false,
			symlinkLoops: [],
		});
	}

	/** The results with the rows a replace left of each file it replaced in; none drops the file. */
	#kept(
		kept: ReadonlyMap<string, readonly TextSearchMatchRow[]>,
	): Pick<TextSearchState, 'fileCount' | 'groups' | 'resultCount'> {
		const groups: TextSearchGroup[] = [];
		let fileCount = 0;
		let resultCount = 0;
		for (const group of this.#state.groups) {
			const files = group.files.flatMap((file) => {
				const rows = kept.get(file.key);
				if (rows === undefined) return [file];
				return rows.length === 0 ? [] : [{ ...file, matches: rows }];
			});
			if (files.length === 0) continue;
			groups.push({ ...group, files });
			fileCount += files.length;
			for (const file of files) resultCount += file.matches.length;
		}
		return { fileCount, groups, resultCount };
	}

	/** The replacement for the box and the query of the results shown, read again as either changes. */
	#replacement(box: TextSearchReplaceBox): TextSearchReplacement | null {
		const query = this.#shownQuery;
		if (!box.shown || query === null || this.#undo === null) return null;
		const read = this.#read;
		if (
			read !== null &&
			read.query === query &&
			read.box.pattern === box.pattern &&
			read.box.preserveCase === box.preserveCase
		) {
			return read.replacement;
		}
		let replacement: TextSearchReplacement | null = null;
		try {
			replacement = new TextSearchReplacement(query, box);
		} catch {
			// A pattern JavaScript cannot read replaces nothing.
		}
		this.#read = { box, query, replacement };
		return replacement;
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
		this.#state = { ...state, replacement: this.#replacement(state.replace) };
		for (const listener of this.#listeners) listener();
	}
}
