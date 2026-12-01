import type { FileTabSearch } from '../../../file-overlay';
import type { TextSearchInput } from '../../model';

/** What a search editor's boxes and toggles hold. */
export interface SearchEditorBoxes extends TextSearchInput {
	/** The context lines box, as typed. */
	readonly contextLines: string;
	readonly only: FileTabSearch['only'];
	/** Toggle Context Lines: whether the results show the lines around each match. */
	readonly showContext: boolean;
	/** Whether files to include and files to exclude show. */
	readonly showDetails: boolean;
}

export const DEFAULT_SEARCH_EDITOR_CONFIG: FileTabSearch = {
	caseSensitive: false,
	contextLines: 0,
	excludes: '',
	includes: '',
	only: null,
	pattern: '',
	regex: false,
	showDetails: false,
	useExcludeSettings: true,
	wholeWord: false,
};

/** VS Code's `search.searchEditor.defaultNumberOfContextLines`, which a new search editor starts with. */
export const DEFAULT_CONTEXT_LINES = 1;

/** Whether a search reads files VS Code's details show: some are included, excluded or not ignored. */
export function searchNeedsDetails(
	input: Pick<TextSearchInput, 'excludes' | 'includes' | 'useExcludeSettings'>,
): boolean {
	return input.includes !== '' || input.excludes !== '' || !input.useExcludeSettings;
}

/** The boxes once they show `config`: without context lines the box keeps the number it holds. */
export function searchEditorBoxes(
	config: FileTabSearch,
	contextLines = String(DEFAULT_CONTEXT_LINES),
): SearchEditorBoxes {
	return {
		...config,
		contextLines: config.contextLines === 0 ? contextLines : String(config.contextLines),
		showContext: config.contextLines !== 0,
	};
}

/** The search the boxes ask for. */
export function searchEditorConfig(boxes: SearchEditorBoxes): FileTabSearch {
	const { contextLines, showContext, ...input } = boxes;
	const lines = showContext ? Number.parseInt(contextLines, 10) : 0;
	return { ...input, contextLines: Number.isNaN(lines) ? 0 : Math.max(lines, 0) };
}

/** Whether two searches are the same, as VS Code tells whether the boxes changed since one started. */
export function sameSearchEditorConfig(one: FileTabSearch, other: FileTabSearch): boolean {
	return (
		one.caseSensitive === other.caseSensitive &&
		one.contextLines === other.contextLines &&
		one.excludes === other.excludes &&
		one.includes === other.includes &&
		one.only === other.only &&
		one.pattern === other.pattern &&
		one.regex === other.regex &&
		one.showDetails === other.showDetails &&
		one.useExcludeSettings === other.useExcludeSettings &&
		one.wholeWord === other.wholeWord
	);
}
