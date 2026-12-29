import type { FileWorkspaceSession } from '../../../file-session';
import {
	addSearched,
	REPLACE_HISTORY_DELAY,
	SEARCH_HISTORY_DELAY,
	type SearchBoxHistories,
	type TextSearchReplacement,
} from '../../model';
import {
	FileTextSearch,
	replacedTextPreview,
	type FileSearchChangedFiles,
	type FileSearchOpenTexts,
	type TextSearchGroup,
	type TextSearchState,
} from '../../text-search';
import type { SearchResultsLayout } from '../types/search-tree-item';
import type {
	SearchViewFileOperations,
	SearchViewReplacePreviews,
} from '../types/search-view-ports';
import type { SearchViewBoxes } from './search-view-boxes';
import { SearchResultsTree } from './SearchResultsTree';

/** What a Workspace's view keeps of its boxes while the window follows another. */
export interface SearchViewMemory {
	readonly boxes: SearchViewBoxes;
	/** The boxes hold what an earlier run of the window left, not searched for since. */
	readonly dormant: boolean;
	readonly histories: SearchBoxHistories;
}

export interface SearchViewModelOptions {
	/** Hears that the boxes changed. */
	readonly changed: () => void;
	/** The files Source Control lists changes of, which Search only in Changed Files searches. */
	readonly changedFiles: FileSearchChangedFiles;
	readonly fileOperations: SearchViewFileOperations;
	/** What the view opens with. */
	readonly memory: SearchViewMemory;
	/**
	 * The text a Workspace's open tabs hold of the files of the machine a search reads, the Workspace's
	 * or with `terminal` that terminal's, unsaved edits included, which each search reads first.
	 */
	readonly openTexts: (workspaceId: string, terminal: string | null) => FileSearchOpenTexts;
	readonly session: FileWorkspaceSession;
}

function fileOf(groups: readonly TextSearchGroup[], key: string) {
	for (const group of groups) {
		const file = group.files.find((each) => each.key === key);
		if (file !== undefined) return file;
	}
	return null;
}

/**
 * Gives a Workspace's replace previews what the view would replace, as VS Code's replace preview
 * follows the search model: a file's text with each match its text still holds replaced as Replace
 * would replace it, by what the replace box held last while it hides, as VS Code keeps its replace
 * string.
 */
function provideReplacePreviews(
	search: FileTextSearch,
	previews: SearchViewReplacePreviews,
): () => void {
	// The replacement the box held last, for the search it was read for.
	let kept: { readonly replacement: TextSearchReplacement; readonly serial: number } | null = null;
	return previews.provide({
		files: () => new Set(search.state.groups.flatMap((group) => group.files.map(({ key }) => key))),
		generation: () => search.state.serial,
		replaced: (key, text) => {
			const { groups, replacement, serial } = search.state;
			if (replacement !== null) kept = { replacement, serial };
			const shown = replacement ?? (kept?.serial === serial ? kept.replacement : null);
			const file = fileOf(groups, key);
			return file === null || shown === null ? null : replacedTextPreview(file, shown, text);
		},
		subscribe: search.subscribe,
	});
}

/**
 * What the Search view shows of one Workspace's session: its search, the results' tree and its layout,
 * whether the details show and what its boxes held before, with the replace previews its replacements
 * reach. Hiding the File Bar keeps all of it, as VS Code keeps its view, and so does showing another
 * session's files, while which it rests. What the boxes hold joins their histories as VS Code's does: the replace box's once
 * it stays as it is, the others' once no search has started for a while.
 */
export class SearchViewModel {
	readonly histories: SearchBoxHistories;
	readonly search: FileTextSearch;
	readonly session: FileWorkspaceSession;
	readonly tree: SearchResultsTree;
	readonly #changed: () => void;
	readonly #listeners = new Set<() => void>();
	/** Gives the replace previews what it would replace, until the returned function is called. */
	readonly #preview: () => () => void;
	#detailsShown: boolean;
	/** The search as it was last followed. */
	#followed: TextSearchState;
	#replaced: ReturnType<typeof setTimeout> | undefined;
	#searched: ReturnType<typeof setTimeout> | undefined;
	#stopPreviews: () => void;

	constructor({
		changed,
		changedFiles,
		fileOperations,
		memory,
		openTexts,
		session,
	}: SearchViewModelOptions) {
		const { workspaceId } = session;
		const { boxes, dormant, histories } = memory;
		this.histories = histories;
		this.session = session;
		this.#changed = changed;
		this.#detailsShown = boxes.detailsShown;
		this.search = new FileTextSearch({
			changedFiles,
			dormant,
			input: boxes.input,
			openTexts: openTexts(workspaceId, session.terminal),
			replace: boxes.replace,
			session,
			undo: {
				hold: () => fileOperations.hold(workspaceId, session.terminal),
				stack: fileOperations.undo(workspaceId),
			},
		});
		this.#followed = this.search.state;
		this.search.subscribe(() => this.#follow());
		this.tree = new SearchResultsTree(this.search, boxes.layout);
		this.#preview = () =>
			this.search.replaces
				? provideReplacePreviews(this.search, fileOperations.previews(workspaceId))
				: () => undefined;
		this.#stopPreviews = this.#preview();
	}

	get boxes(): SearchViewBoxes {
		const { input, replace } = this.search.state;
		return { detailsShown: this.#detailsShown, input, layout: this.layout, replace };
	}

	get memory(): SearchViewMemory {
		return { boxes: this.boxes, dormant: this.search.dormant, histories: this.histories };
	}

	/** Whether the view shows files to include and exclude, VS Code's search details. */
	get detailsShown(): boolean {
		return this.#detailsShown;
	}

	/** How the view lays out the results. */
	get layout(): SearchResultsLayout {
		return this.tree.layout;
	}

	showDetails(shown: boolean): void {
		if (shown === this.#detailsShown) return;
		this.#detailsShown = shown;
		this.#announce();
	}

	showLayout(layout: SearchResultsLayout): void {
		if (layout === this.layout) return;
		this.tree.setLayout(layout);
		this.#announce();
	}

	/**
	 * Calls `listener` as the details show or hide or the results' layout changes; the returned function
	 * stops following.
	 */
	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** Stands still until `wake`, with its results as they are. */
	rest(): void {
		clearTimeout(this.#replaced);
		clearTimeout(this.#searched);
		this.#stopPreviews();
		this.search.rest();
	}

	/** Follows its session again. */
	wake(): void {
		this.search.wake();
		this.#stopPreviews = this.#preview();
	}

	dispose(): void {
		clearTimeout(this.#replaced);
		clearTimeout(this.#searched);
		this.#stopPreviews();
		this.tree.dispose();
		this.search.dispose();
		this.#listeners.clear();
	}

	#announce(): void {
		for (const listener of this.#listeners) listener();
		this.#changed();
	}

	#follow(): void {
		const before = this.#followed;
		const now = this.search.state;
		this.#followed = now;
		if (now.serial !== before.serial) {
			clearTimeout(this.#searched);
			this.#searched = setTimeout(() => {
				addSearched(this.histories, this.search.state.input);
			}, SEARCH_HISTORY_DELAY);
		}
		if (now.replace.pattern !== before.replace.pattern) {
			clearTimeout(this.#replaced);
			this.#replaced = setTimeout(() => {
				this.histories.replace.add(this.search.state.replace.pattern);
			}, REPLACE_HISTORY_DELAY);
		}
		if (now.input !== before.input || now.replace !== before.replace) this.#changed();
	}
}
