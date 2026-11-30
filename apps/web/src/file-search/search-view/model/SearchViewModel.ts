import type { FileWorkspaceSession } from '../../../file-session';
import type { TextSearchReplacement } from '../../model';
import {
	FileTextSearch,
	replacedTextPreview,
	type FileSearchOpenText,
	type TextSearchGroup,
} from '../../text-search';
import type {
	SearchViewFileOperations,
	SearchViewReplacePreviews,
} from '../types/search-view-ports';
import type { SearchViewBoxes } from './search-view-boxes';
import { SearchResultsTree } from './SearchResultsTree';

export interface SearchViewModelOptions {
	/** The boxes as the view opens with them. */
	readonly boxes: SearchViewBoxes;
	readonly fileOperations: SearchViewFileOperations;
	/** The text a Workspace's open tabs hold, unsaved edits included, which each search reads first. */
	readonly openTexts: (workspaceId: string) => readonly FileSearchOpenText[];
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
 * What the Search view shows of one Workspace's session: its search, the results' tree and whether
 * the details show, with the replace previews its replacements reach. It lives as long as the File
 * Bar holds the session, so hiding the File Bar keeps all of it, as VS Code keeps its view.
 */
export class SearchViewModel {
	readonly search: FileTextSearch;
	readonly session: FileWorkspaceSession;
	readonly tree: SearchResultsTree;
	readonly #listeners = new Set<() => void>();
	readonly #stopPreviews: (() => void) | null;
	#detailsShown: boolean;

	constructor({ boxes, fileOperations, openTexts, session }: SearchViewModelOptions) {
		const { workspaceId } = session;
		this.session = session;
		this.#detailsShown = boxes.detailsShown;
		this.search = new FileTextSearch({
			input: boxes.input,
			openTexts: () => openTexts(workspaceId),
			replace: boxes.replace,
			session,
			undo: {
				hold: () => fileOperations.hold(workspaceId),
				stack: fileOperations.undo(workspaceId),
			},
		});
		this.tree = new SearchResultsTree(this.search);
		this.#stopPreviews = this.search.replaces
			? provideReplacePreviews(this.search, fileOperations.previews(workspaceId))
			: null;
	}

	get boxes(): SearchViewBoxes {
		const { input, replace } = this.search.state;
		return { detailsShown: this.#detailsShown, input, replace };
	}

	/** Whether the view shows files to include and exclude, VS Code's search details. */
	get detailsShown(): boolean {
		return this.#detailsShown;
	}

	showDetails(shown: boolean): void {
		if (shown === this.#detailsShown) return;
		this.#detailsShown = shown;
		for (const listener of this.#listeners) listener();
	}

	/** Calls `listener` as the details show or hide; the returned function stops following. */
	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	dispose(): void {
		this.#stopPreviews?.();
		this.tree.dispose();
		this.search.dispose();
		this.#listeners.clear();
	}
}
