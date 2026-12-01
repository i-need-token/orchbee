import type { TextSearchInput } from '../../model';
import type { TextSearchReplaceBox } from '../../text-search';
import type { SearchResultsLayout } from '../types/search-tree-item';

/**
 * What the view's boxes hold, whether it shows files to include and exclude, and how it lays out its
 * results.
 */
export interface SearchViewBoxes {
	readonly detailsShown: boolean;
	readonly input: TextSearchInput;
	readonly layout: SearchResultsLayout;
	readonly replace: TextSearchReplaceBox;
}

/**
 * The boxes as VS Code's Search view first opens: all empty, the exclude settings in use and the
 * replace box shown, over a list of results.
 */
export const EMPTY_SEARCH_VIEW_BOXES: SearchViewBoxes = {
	detailsShown: false,
	input: {
		caseSensitive: false,
		excludes: '',
		includes: '',
		only: null,
		pattern: '',
		regex: false,
		useExcludeSettings: true,
		wholeWord: false,
	},
	layout: 'list',
	replace: { pattern: '', preserveCase: false, shown: true },
};
