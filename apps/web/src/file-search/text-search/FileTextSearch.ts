import {
	filePathKey,
	type FileChange,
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
	planTextSearch,
	sameFileRoot,
	searchRegexError,
	TextSearchReplacement,
	typedPatternDelay,
	TYPING_DELAY,
	type TextSearchInput,
	type TextSearchPlan,
} from '../model';
import type { FileSearchChangedFiles } from './file-search-changed-files';
import { FoundFiles, type FoundResults } from './FoundFiles';
import { OpenTextFollower } from './OpenTextFollower';
import { replaceTextSearch } from './replaceTextSearch';
import {
	searchOpenTexts,
	type FileSearchOpenText,
	type FileSearchOpenTexts,
} from './searchOpenTexts';
import { textSearchFiles } from './text-search-files';
import {
	textSearchRowId,
	type TextSearchFileResult,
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
export interface TextSearchState extends FoundResults {
	/**
	 * Rows were dismissed or replaced, or their files edited or deleted, since the last search, after
	 * which VS Code's messages only count what is left.
	 */
	readonly amended: boolean;
	/** Why the last search failed; null unless its phase is `failed`. */
	readonly error: FileError | null;
	readonly input: TextSearchInput;
	/** Why the search box's regular expression cannot be read; null while it can. */
	readonly invalidRegex: string | null;
	/** The search stopped at the most results it takes. */
	readonly limitHit: boolean;
	/** The first folder asked for, where none of them exists, so nothing was searched; null otherwise. */
	readonly missingFolder: string | null;
	/** Matched lines left out because they were too long to carry. */
	readonly omittedLongLines: number;
	readonly phase: TextSearchPhase;
	/** Whether the progress bar shows: at once for a search asked at once, after 300 ms for one typed. */
	readonly progress: boolean;
	/** The last search was of the boxes it opened with and ran by itself. */
	readonly reopened: boolean;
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
	/** The files Source Control lists changes of. */
	readonly changedFiles: FileSearchChangedFiles;
	/**
	 * The boxes hold what an earlier run of the window left, which searches only once asked to, as VS
	 * Code's view comes back without results.
	 */
	readonly dormant: boolean;
	/** The boxes as the view opens with them. */
	readonly input: TextSearchInput;
	/** The text the session's Workspace's open tabs hold, unsaved edits included. */
	readonly openTexts: FileSearchOpenTexts;
	/** The replace box as the view opens with it. */
	readonly replace: TextSearchReplaceBox;
	readonly session: FileWorkspaceSession;
	/** Where a replace keeps its change; without it nothing replaces. */
	readonly undo: TextSearchUndo | null;
}

/** One search, from its start to its end. */
interface TextSearchRun {
	readonly controller: AbortController;
	/** What it found, which takes the place of the search's before with its first file or its end. */
	readonly found: FoundFiles;
	/** Files the open tabs answered for, whose results from the disk are dropped. */
	readonly openKeys: ReadonlySet<string>;
	/** Files the backend found while the stream delay holds them back. */
	readonly queue: FileTextFile[];
	readonly rules: FilePathRules;
	readonly timers: ReturnType<typeof setTimeout>[];
	/** Results arrived since the view last showed them. */
	changed: boolean;
	limitHit: boolean;
	streaming: boolean;
}

/** How a search ended: with what the backend answered, or cancelled by the person. */
type TextSearchEnding = FileResult<FileTextSearchEnd> | { readonly kind: 'cancelled' };

const PROGRESS_DELAY = 300;
const SLOW_DELAY = 2000;
/** How long the backend's results wait, so open tabs' alone do not flash first. */
const STREAM_DELAY = 150;
/** How often a running search shows what arrived. */
const REFRESH_INTERVAL = 80;
/** How long the root stays put before the search follows it. */
const ROOT_SETTLE = 500;

const NO_RESULTS: FoundResults = { fileCount: 0, groups: [], resultCount: 0 };

function sameFiles(one: readonly string[], other: readonly string[]): boolean {
	return one.length === other.length && one.every((file, index) => file === other[index]);
}

function rootPath(root: FileRoot | null): string | null {
	return root === null || root.state === 'none' ? null : root.path;
}

/**
 * The File Bar's text search of one Workspace, VS Code's Search view model: each search reads the
 * boxes, searches the open tabs' text in memory first, unsaved edits included, and streams the
 * backend's results for the other files, dropping those for files the tabs answered for. It
 * searches as VS Code's view triggers it, the folders asked for that exist, keeps the previous
 * results until the next search adds its first, shows what arrived every 80 ms, and searches again
 * when the root moves, at once while the view shows and once it shows otherwise. The results follow
 * the open tabs' edits and the files that are deleted, and while the view shows, the tabs highlight
 * them. While it searches only changed files, it searches again as other files are changed, and once
 * none is, it no longer searches only those. It replaces as VS Code's Replace and Replace All do, and
 * keeps each replace's change on the Workspace's undo stack.
 */
export class FileTextSearch {
	readonly #changedFiles: FileSearchChangedFiles;
	readonly #follower: OpenTextFollower;
	readonly #listeners = new Set<() => void>();
	readonly #openTexts: FileSearchOpenTexts;
	readonly #session: FileWorkspaceSession;
	readonly #undo: TextSearchUndo | null;
	#asked: ReturnType<typeof setTimeout> | null = null;
	/** Ends the look at whether the folders of the search asked for exist. */
	#checking: AbortController | null = null;
	/** The match opened last, which the cursor has not left: its file's key and its row's identity. */
	#current: { readonly file: string; readonly row: string } | null = null;
	#disposed = false;
	#dormant: boolean;
	/** What the search whose results show found; null while no search's show. */
	#found: FoundFiles | null = null;
	/** The replacement last read, kept while the box and the query it was read for stay. */
	#read: {
		readonly box: TextSearchReplaceBox;
		readonly query: FileTextQuery;
		readonly replacement: TextSearchReplacement | null;
	} | null = null;
	/** Ends the running replace's requests as the search goes. */
	#replacing: AbortController | null = null;
	/** The next search is of the boxes it opened with and runs by itself. */
	#reopening: boolean;
	/** The search waits for the view to show. */
	#rerunWhenShown: boolean;
	#root: FileRoot | null = null;
	#rootSettling: ReturnType<typeof setTimeout> | null = null;
	#rules: FilePathRules | null = null;
	#run: TextSearchRun | null = null;
	/** The changed files the last search searched only; null where it searched others. */
	#searchedChanges: readonly string[] | null = null;
	/** The root the last search searched; undefined before the first. */
	#searchedRoot: string | null | undefined = undefined;
	#shown = false;
	#state: TextSearchState;
	/** Stops following the changed files; null while they are not followed. */
	#stopChanges: (() => void) | null = null;
	/** Stops following the root; null while the search rests. */
	#unsubscribe: (() => void) | null;
	/** A search asked before the root or the changed files came, and whether it was typed. */
	#waiting: { readonly typed: boolean } | null = null;

	constructor(options: FileTextSearchOptions) {
		this.#changedFiles = options.changedFiles;
		this.#openTexts = options.openTexts;
		this.#session = options.session;
		this.#undo = options.session.capabilities.has('files-edit') ? options.undo : null;
		this.#follower = new OpenTextFollower({
			edited: (text) => this.#edited(text),
			keyOf: (path) => (this.#rules === null ? path : filePathKey(path, this.#rules)),
			listed: () => this.#followNewFiles(),
			matchesOf: (key) => this.#matchesOf(key),
			moved: () => this.#setCurrent(null),
			openTexts: options.openTexts,
		});
		this.#state = {
			...NO_RESULTS,
			amended: false,
			error: null,
			input: options.input,
			invalidRegex: searchRegexError(options.input),
			limitHit: false,
			missingFolder: null,
			omittedLongLines: 0,
			phase: 'idle',
			progress: false,
			reopened: false,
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
		this.#dormant = options.dormant;
		this.#rerunWhenShown = !options.dormant && options.input.pattern !== '';
		this.#reopening = this.#rerunWhenShown;
		this.#unsubscribe = options.session.subscribe((event) => this.#follow(event));
	}

	get state(): TextSearchState {
		return this.#state;
	}

	/** Whether the boxes still hold what an earlier run of the window left, not searched for since. */
	get dormant(): boolean {
		return this.#dormant;
	}

	/** The Workspace's path rules, once its root stream has told them. */
	get rules(): FilePathRules | null {
		return this.#rules;
	}

	/** The root as the session last told it; null before the first. */
	get root(): FileRoot | null {
		return this.#root;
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
		this.#followChanges();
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
		const query = this.#found?.query;
		const rules = this.#rules;
		const undo = this.#undo;
		if (
			this.#disposed ||
			state.replacing ||
			replacement === null ||
			query === undefined ||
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
			openTexts: this.#openTexts.list(),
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
					openTexts: () => this.#openTexts.list(),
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
		const found = same ? this.#found : null;
		for (const { file, rows } of chosen) {
			const left = kept.get(file.key);
			if (left !== undefined) found?.replaced(file.key, left, rows === null);
		}
		this.#publish({
			...current,
			...found?.results(),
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
		this.#found?.dismiss(targets);
		this.#amend();
	}

	/**
	 * A match was opened, which stands out from the others in its file's editors, as VS Code's does,
	 * until the cursor leaves it or another one opens.
	 */
	opened(file: TextSearchFileResult, row: TextSearchMatchRow): void {
		if (!this.#disposed) this.#setCurrent({ file: file.key, row: textSearchRowId(row) });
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
	 * with, or if the root moved while it was hidden. The open tabs highlight its matches while it
	 * shows.
	 */
	setShown(shown: boolean): void {
		if (this.#shown === shown) return;
		this.#shown = shown;
		this.#follower.highlight();
		this.#followChanges();
		if (shown && this.#rerunWhenShown) {
			this.#rerunWhenShown = false;
			this.#search(false);
		}
	}

	/**
	 * Stands still until `wake`, as while the window follows another session: the results stay, and a
	 * search that had not ended starts again as the view shows.
	 */
	rest(): void {
		if (this.#disposed || this.#unsubscribe === null) return;
		this.#unsubscribe();
		this.#unsubscribe = null;
		this.setShown(false);
		this.#rerunWhenShown ||=
			this.#asked !== null ||
			this.#checking !== null ||
			this.#rootSettling !== null ||
			this.#run !== null ||
			this.#waiting !== null;
		this.#cancelAsked();
		if (this.#rootSettling !== null) clearTimeout(this.#rootSettling);
		this.#rootSettling = null;
		this.#waiting = null;
		this.#stop();
		this.#follower.follow(null);
	}

	/** Follows the root and the open tabs again, with the results the last search found. */
	wake(): void {
		if (this.#disposed || this.#unsubscribe !== null) return;
		this.#follower.follow(this.#found);
		this.#followNewFiles();
		this.#unsubscribe = this.#session.subscribe((event) => this.#follow(event));
	}

	/** Stops searching, replacing and following the root. */
	dispose(): void {
		if (this.#disposed) return;
		this.rest();
		this.#disposed = true;
		this.#replacing?.abort();
		this.#found = null;
		this.#listeners.clear();
	}

	#ask(trigger: TextSearchTrigger): void {
		this.#cancelAsked();
		this.#dormant = false;
		const { input } = this.#state;
		let delay: number | null = 0;
		if (trigger === 'globs-typed') delay = TYPING_DELAY;
		else if (trigger === 'pattern-typed') delay = typedPatternDelay(input);
		if (delay === null) return;
		this.#reopening = false;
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
		this.#checking?.abort();
		this.#checking = null;
		if (this.#asked === null) return;
		clearTimeout(this.#asked);
		this.#asked = null;
	}

	#follow(event: FileRootEvent): void {
		if (event.kind === 'gap') return;
		if (event.kind === 'snapshot') this.#rules = event.rules;
		else this.#followDeleted(event.changes);
		const root = event.root;
		if (root === null || sameFileRoot(this.#root, root)) return;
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

	/** Follows the changed files while the view shows and searches only those. */
	#followChanges(): void {
		const follows = !this.#disposed && this.#shown && this.#state.input.only === 'changed-files';
		if (follows === (this.#stopChanges !== null)) return;
		if (!follows) {
			this.#stopChanges?.();
			this.#stopChanges = null;
			return;
		}
		this.#stopChanges = this.#changedFiles.subscribe(() => this.#followChanged());
		this.#followChanged();
	}

	/**
	 * Searches again once other files are changed. With none, VS Code's button turns itself off, and
	 * what it found stays.
	 */
	#followChanged(): void {
		if (this.#stopChanges === null) return;
		const files = this.#changedFiles.list();
		if (files === null) return;
		if (files.length === 0) {
			this.#waiting = null;
			this.#publish({ ...this.#state, input: { ...this.#state.input, only: null } });
			this.#followChanges();
			return;
		}
		const searched = this.#searchedChanges;
		if (this.#waiting !== null) this.#search(this.#waiting.typed);
		else if (searched !== null && !sameFiles(files, searched)) this.#search(false);
	}

	/** The results without the files deleted, as VS Code's view drops them. */
	#followDeleted(changes: readonly FileChange[]): void {
		const deleted = changes.flatMap(({ path, type }) => (type === 'deleted' ? [path] : []));
		if (deleted.length > 0 && this.#found?.delete(deleted) === true) this.#amend();
	}

	/**
	 * The results' new files as their tabs show them now: by the words of their first lines, and gone
	 * once their tabs close or save them as files, as VS Code's results of an untitled editor go.
	 */
	#followNewFiles(): void {
		const rules = this.#rules;
		if (rules === null || this.#found?.keepNewFiles(this.#newFiles(rules)) !== true) return;
		this.#amend();
	}

	/** The words that name each open new file's tab, by the file's key. */
	#newFiles(rules: FilePathRules): ReadonlyMap<string, string | undefined> {
		const files = [...this.#openTexts.newFiles()];
		return new Map(files.map(([name, words]) => [filePathKey(name, rules), words]));
	}

	/** Searches an edited text again for its file's rows; false while a replace edits it. */
	#edited(text: FileSearchOpenText): boolean {
		const found = this.#found;
		const rules = this.#rules;
		if (this.#disposed || found === null || rules === null) return true;
		if (this.#state.replacing) return false;
		const [file] = searchOpenTexts([text], found.query, () => true, rules).files;
		found.searchedAgain(filePathKey(text.path, rules), file);
		this.#amend();
		return true;
	}

	/** What the results show of an open text while the view shows; null for nothing. */
	#matchesOf(key: string) {
		const rows = this.#shown ? this.#found?.rows(key) : undefined;
		if (rows === undefined) return null;
		const current = this.#current;
		const row =
			current?.file === key
				? rows.find((each) => textSearchRowId(each) === current.row)
				: undefined;
		return { current: row ?? null, rows };
	}

	#setCurrent(current: { readonly file: string; readonly row: string } | null): void {
		this.#current = current;
		this.#follower.highlight();
	}

	/** Shows what is left of the results. */
	#amend(): void {
		this.#publish({
			...this.#state,
			...this.#found?.results(),
			amended: true,
			replaced: null,
		});
	}

	#search(typed: boolean): void {
		if (this.#disposed) return;
		this.#cancelAsked();
		const { input } = this.#state;
		const rules = this.#rules;
		if (input.pattern === '') {
			this.#clearResults(input);
			return;
		}
		if (searchRegexError(input) !== null) return;
		const changes = input.only === 'changed-files' ? this.#changedFiles.list() : null;
		if (
			rules === null ||
			this.#root === null ||
			(input.only === 'changed-files' && changes === null)
		) {
			this.#waiting = { typed };
			return;
		}
		this.#waiting = null;
		this.#searchedChanges = changes;
		const root = rootPath(this.#root);
		this.#searchedRoot = root;
		this.#rerunWhenShown = false;
		const files = input.only === 'open-editors' ? this.#openTexts.files() : changes;
		const plan = planTextSearch(input, root ?? '', rules, files);
		const start = (folders: FileTextQuery['folders']): void => {
			this.#start(input, root, { ...plan, query: { ...plan.query, folders } }, typed, rules);
		};
		const { folders } = plan.query;
		const [first] = folders;
		if (root === null || first === undefined) start([]);
		else if (this.#root.state === 'present' && folders.every(({ path }) => path === root)) {
			start(folders);
		} else void this.#check(folders, first.path, start);
	}

	/**
	 * Goes on with those of the folders that exist, as VS Code's view does before it searches; where
	 * none does, it clears the results and names the first.
	 */
	async #check(
		folders: FileTextQuery['folders'],
		first: string,
		start: (folders: FileTextQuery['folders']) => void,
	): Promise<void> {
		const controller = new AbortController();
		this.#checking = controller;
		const stats = await Promise.all(
			folders.map(({ path }) => this.#session.search.statTyped(path, controller.signal)),
		);
		if (this.#checking !== controller) return;
		this.#checking = null;
		// A folder that could not be looked at is left to the search, which says why it cannot either.
		const present = folders.filter((_folder, index) => {
			const stat = stats[index];
			return stat?.kind !== 'ok' || stat.value.kind === 'entry';
		});
		if (present.length > 0) start(present);
		else this.#clearResults(this.#state.input, first);
	}

	/** Starts a search of the folders that exist. */
	#start(
		input: TextSearchInput,
		root: string | null,
		{ admits, query }: TextSearchPlan,
		typed: boolean,
		rules: FilePathRules,
	): void {
		this.#stop();
		const open = searchOpenTexts(this.#openTexts.list(), query, admits, rules);
		const run: TextSearchRun = {
			changed: false,
			controller: new AbortController(),
			found: new FoundFiles(query, rules),
			limitHit: open.limitHit,
			openKeys: open.keys,
			queue: [],
			rules,
			streaming: false,
			timers: [],
		};
		this.#run = run;
		this.#add(run, open.files);
		run.found.keepNewFiles(this.#newFiles(rules));
		this.#publish({
			...this.#state,
			...(this.#found === run.found ? run.found.results() : {}),
			amended: false,
			error: null,
			limitHit: false,
			missingFolder: null,
			omittedLongLines: 0,
			phase: 'searching',
			progress: !typed,
			reopened: this.#reopening,
			replaced: null,
			root,
			searched: input,
			serial: this.#state.serial + 1,
			slow: false,
			symlinkLoops: [],
		});
		this.#reopening = false;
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
		run.changed = true;
		run.found.add(files);
		this.#take(run.found);
	}

	/** The results show what another search found from now on; null for none. */
	#take(found: FoundFiles | null): void {
		if (this.#found === found) return;
		this.#current = null;
		this.#found = found;
	}

	#show(run: TextSearchRun): void {
		run.changed = false;
		this.#publish({ ...this.#state, ...run.found.results() });
	}

	#end(run: TextSearchRun, ended: TextSearchEnding): void {
		this.#stop();
		// What the stream delay held back joins, and puts away the previous results if nothing did.
		this.#add(run, run.queue.splice(0));
		this.#take(run.found);
		const results = run.found.results();
		const base = { ...this.#state, ...results, amended: false, progress: false, slow: false };
		if (ended.kind === 'cancelled') {
			this.#publish({
				...base,
				error: null,
				limitHit: run.limitHit,
				phase: 'cancelled',
				reopened: false,
			});
			return;
		}
		if (ended.kind === 'error') {
			const cancelled = ended.error.code === 'cancelled';
			// A failed search shows no results, as VS Code's view clears them on an error.
			if (!cancelled) this.#take(null);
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

	/**
	 * Clears the results and stops searching, with the boxes as `input` holds them, for a folder that
	 * does not exist where it is why.
	 */
	#clearResults(input: TextSearchInput, missingFolder: string | null = null): void {
		this.#cancelAsked();
		this.#stop();
		this.#take(null);
		this.#searchedChanges = null;
		this.#waiting = null;
		this.#publish({
			...this.#state,
			...NO_RESULTS,
			amended: false,
			error: null,
			input,
			invalidRegex: searchRegexError(input),
			limitHit: false,
			missingFolder,
			omittedLongLines: 0,
			phase: 'idle',
			progress: false,
			replaced: null,
			searched: null,
			slow: false,
			symlinkLoops: [],
		});
	}

	/** The replacement for the box and the query of the results shown, read again as either changes. */
	#replacement(box: TextSearchReplaceBox): TextSearchReplacement | null {
		const query = this.#found?.query;
		if (!box.shown || query === undefined || this.#undo === null) return null;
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
		const { groups } = this.#state;
		this.#state = { ...state, replacement: this.#replacement(state.replace) };
		// A replace that ends while the search rests follows nothing.
		if (state.groups !== groups && this.#unsubscribe !== null) this.#follower.follow(this.#found);
		for (const listener of this.#listeners) listener();
	}
}
