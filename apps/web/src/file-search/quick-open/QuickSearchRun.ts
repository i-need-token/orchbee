import {
	filePathKey,
	type FilePathRules,
	type FileRoot,
	type FileRootEvent,
	type FileWorkspaceSession,
} from '../../file-session';
import { planTextSearch, plainTextSearchInput, sameFileRoot } from '../model';
import {
	FoundFiles,
	searchOpenTexts,
	type FileSearchOpenTexts,
	type TextSearchFileResult,
} from '../text-search';
import type { QuickOpenEntry, QuickOpenUpdate } from './quick-open-rows';
import {
	QUICK_SEARCH_MAXIMUM_FILES,
	QUICK_SEARCH_VIEW_BUTTON,
	quickSearchEntries,
	type QuickSearchRowTexts,
} from './quick-search-picks';
import { waited } from './waited';

/** How long typing pauses before the files on the disk are searched. */
const SEARCH_DELAY_MILLISECONDS = 75;

/** Quick search's copy, in the person's language. */
export interface QuickSearchTexts extends QuickSearchRowTexts {
	readonly enterTerm: string;
	readonly noResults: string;
	readonly placeholder: string;
	readonly searchFailed: string;
}

export interface QuickSearchRunOptions {
	/**
	 * The path of the file that the overlay's active tab shows, whose matches come first, or a new
	 * file's name; null for none.
	 */
	readonly activePath: () => string | null;
	/** The text the Workspace's open tabs hold, unsaved edits included. */
	readonly openTexts: FileSearchOpenTexts;
	readonly session: FileWorkspaceSession;
	readonly texts: QuickSearchTexts;
}

/** The pick's latest call for rows: the text to find and where its rows show. */
interface QuickSearchAsk {
	readonly pattern: string;
	readonly show: (update: QuickOpenUpdate) => void;
	readonly signal: AbortSignal;
}

/**
 * One open of Quick Open's quick search: VS Code's text search provider. For each text it shows what
 * the open tabs hold at once, unsaved edits included, the active tab's file first, and the other
 * files' rows below once the disk's search ended. A root that moves while it shows searches again,
 * keeping the rows shown until the new ones come.
 */
export class QuickSearchRun {
	readonly #options: QuickSearchRunOptions;
	readonly #unsubscribe: () => void;
	#ask: QuickSearchAsk | null = null;
	/** The rows shown last, which stay while a text that the open tabs do not hold is searched. */
	#lastEntries: readonly QuickOpenEntry[] = [];
	#root: FileRoot | null = null;
	#rules: FilePathRules | null = null;
	#searching: AbortController | null = null;

	constructor(options: QuickSearchRunOptions) {
		this.#options = options;
		this.#unsubscribe = options.session.subscribe((event) => this.#follow(event));
	}

	/** Stops following the root and searching. */
	dispose(): void {
		this.#unsubscribe();
		this.stop();
	}

	/** Stops searching until the next text, as while another session finds the rows. */
	stop(): void {
		this.#searching?.abort();
		this.#searching = null;
		this.#ask = null;
		this.#lastEntries = [];
	}

	/** The session's rows for the text after its prefix. */
	provide(pattern: string, show: (update: QuickOpenUpdate) => void, signal: AbortSignal): void {
		const ask: QuickSearchAsk = { pattern, show, signal };
		this.#ask = ask;
		if (pattern === '') {
			this.#searching?.abort();
			this.#present(ask, { empty: this.#options.texts.enterTerm, entries: [] });
			return;
		}
		// The rows wait for the root, which the session reports first.
		if (this.#rules === null || this.#root === null) {
			this.#present(ask, { busy: true, empty: '', entries: this.#lastEntries });
			return;
		}
		void this.#search(ask, this.#root, this.#rules, false);
	}

	#present(ask: QuickSearchAsk, update: QuickOpenUpdate): void {
		if (ask.signal.aborted) return;
		const { openInSearchView, placeholder } = this.#options.texts;
		this.#lastEntries = update.entries;
		ask.show({
			...update,
			fieldButtons: [
				{ icon: 'go-to-search', id: QUICK_SEARCH_VIEW_BUTTON, label: openInSearchView },
			],
			placeholder,
		});
	}

	#follow(event: FileRootEvent): void {
		if (event.kind === 'gap') return;
		if (event.kind === 'snapshot') this.#rules = event.rules;
		const { root } = event;
		const rules = this.#rules;
		if (root === null || rules === null || sameFileRoot(this.#root, root)) return;
		const first = this.#root === null;
		this.#root = root;
		const ask = this.#ask;
		if (ask !== null && ask.pattern !== '') void this.#search(ask, root, rules, !first);
	}

	/** Finds a text's rows; `again` for the same text, whose rows stay until the new ones come. */
	async #search(
		ask: QuickSearchAsk,
		root: FileRoot,
		rules: FilePathRules,
		again: boolean,
	): Promise<void> {
		this.#searching?.abort();
		const searching = new AbortController();
		this.#searching = searching;
		const signal = AbortSignal.any([ask.signal, searching.signal]);
		const { activePath, openTexts, session, texts } = this.#options;
		const path = root.state === 'none' ? null : root.path;
		const input = plainTextSearchInput(ask.pattern);
		const { admits, query } = planTextSearch(input, path ?? '', rules, null);
		const open = searchOpenTexts(openTexts.list(), query, admits, rules);
		const found = new FoundFiles(query, rules);
		found.add(open.files);
		const active = activePath();
		const first = filesOf(found, active === null ? null : filePathKey(active, rules));
		const options = { root: path, rules, texts };
		const firstEntries = quickSearchEntries(first, {
			...options,
			limit: QUICK_SEARCH_MAXIMUM_FILES,
		});
		const searches =
			first.length < QUICK_SEARCH_MAXIMUM_FILES &&
			root.state === 'present' &&
			session.capabilities.has('files-search');
		if (!searches) {
			this.#present(ask, { empty: texts.noResults, entries: firstEntries, keepActive: again });
			return;
		}
		// VS Code skips open tabs that hold nothing of the text, so the rows shown stay, busy.
		const shown = !again && first.length > 0;
		this.#present(ask, {
			busy: true,
			empty: texts.noResults,
			entries: shown ? firstEntries : this.#lastEntries,
			keepActive: !shown,
		});
		if (!(await waited(SEARCH_DELAY_MILLISECONDS, signal))) return;
		const rest = new FoundFiles(query, rules);
		const ended = await session.search.text(
			query,
			(files) => rest.add(files.filter((file) => !open.keys.has(filePathKey(file.path, rules)))),
			signal,
		);
		if (signal.aborted) return;
		const failed = ended.kind === 'error' && ended.error.code !== 'cancelled';
		this.#present(ask, {
			empty: failed ? texts.searchFailed : texts.noResults,
			entries: [
				...firstEntries,
				...quickSearchEntries(filesOf(rest, null), {
					...options,
					limit: QUICK_SEARCH_MAXIMUM_FILES - first.length,
				}),
			],
			keepActive: again || shown,
		});
	}
}

/** The files found, the active one first and the others in the Search view's order. */
function filesOf(found: FoundFiles, active: string | null): readonly TextSearchFileResult[] {
	const files = found.results().groups.flatMap((group) => group.files);
	const shown = files.find(({ key }) => key === active);
	return shown === undefined ? files : [shown, ...files.filter((file) => file !== shown)];
}
