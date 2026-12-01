import type { TextSearchInput } from '../../model';
import type { TextSearchReplaceBox } from '../../text-search';

/** What the view's boxes hold, and whether it shows files to include and exclude. */
export interface SearchViewBoxes {
	readonly detailsShown: boolean;
	readonly input: TextSearchInput;
	readonly replace: TextSearchReplaceBox;
}

/**
 * The boxes as VS Code's Search view first opens: all empty, the exclude settings in use and the
 * replace box shown.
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
	replace: { pattern: '', preserveCase: false, shown: true },
};
