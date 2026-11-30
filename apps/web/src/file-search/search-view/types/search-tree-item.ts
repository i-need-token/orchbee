import type { TextSearchFileResult, TextSearchGroup, TextSearchMatchRow } from '../../text-search';

/** A match's item, with the file it lies in. */
export interface SearchTreeMatch {
	readonly file: TextSearchFileResult;
	readonly kind: 'match';
	readonly match: TextSearchMatchRow;
}

/** One item of the Search view's results tree. */
export type SearchTreeItem =
	/** The tree's input, which has no row. */
	| { readonly kind: 'input' }
	/** A folder searched, or VS Code's Other files, shown while the results lie in more than one. */
	| { readonly group: TextSearchGroup; readonly kind: 'group' }
	| { readonly file: TextSearchFileResult; readonly kind: 'file' }
	| SearchTreeMatch;
