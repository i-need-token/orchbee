import type { ActionSignature } from '@orchbee/actions';

/**
 * The search editor's Actions, VS Code's commands on it, which exist while the file overlay shows one.
 * The Workbench's shortcut table binds their keys, and the overlay shows Search Again with the editor.
 */
export const SEARCH_EDITOR_ACTION_IDS = {
	decreaseContextLines: 'search-editor.context-lines.decrease',
	deleteFileResults: 'search-editor.file-results.delete',
	focusExcludes: 'search-editor.excludes.focus',
	focusIncludes: 'search-editor.includes.focus',
	focusInput: 'search-editor.input.focus',
	increaseContextLines: 'search-editor.context-lines.increase',
	searchAgain: 'search-editor.search.run-again',
	selectAllMatches: 'search-editor.matches.select-all',
	toggleCaseSensitive: 'search-editor.case-sensitive.toggle',
	toggleContextLines: 'search-editor.context-lines.toggle',
	toggleRegex: 'search-editor.regex.toggle',
	toggleWholeWord: 'search-editor.whole-word.toggle',
} as const;

/**
 * VS Code's commands that open a search editor, which the Workbench registers while a Workspace shows:
 * a new one, from the Search view's boxes or not, the one active last, and one that runs the Search
 * view's search again.
 */
export const SEARCH_EDITOR_OPEN_ACTION_IDS = {
	newEditor: 'search-editor.editor.new',
	newEditorFromView: 'search-editor.editor.new-from-view',
	open: 'search-editor.editor.open',
	openResults: 'search-editor.results.open',
	openToSide: 'search-editor.editor.open-to-side',
} as const;

export interface SearchEditorOpenActionCatalog {
	readonly [SEARCH_EDITOR_OPEN_ACTION_IDS.newEditor]: ActionSignature<void>;
	readonly [SEARCH_EDITOR_OPEN_ACTION_IDS.newEditorFromView]: ActionSignature<void>;
	readonly [SEARCH_EDITOR_OPEN_ACTION_IDS.open]: ActionSignature<void>;
	readonly [SEARCH_EDITOR_OPEN_ACTION_IDS.openResults]: ActionSignature<void>;
	readonly [SEARCH_EDITOR_OPEN_ACTION_IDS.openToSide]: ActionSignature<void>;
}
