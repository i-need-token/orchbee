import type { TextSearchSeed } from '../../model';

/**
 * What the Search view is asked for as it shows: Find in Files fills the search box from its seed,
 * if any, Replace in Files also opens the replace box, Find in Folder fills files to include, and
 * Focus Next or Previous Search Result opens the next match, as VS Code's do.
 */
export type SearchViewFind =
	| {
			readonly kind: 'files';
			/** Replace in Files, which opens the replace box. */
			readonly replace: boolean;
			readonly seed: TextSearchSeed | null;
	  }
	| { readonly includes: string; readonly kind: 'folders' }
	| { readonly direction: 'next' | 'previous'; readonly kind: 'result' };

/** The latest ask, which the view takes once, as soon as it can search. */
export interface SearchViewFindRequest {
	/** The ask no view has taken yet, which only the first call returns; null after it. */
	readonly take: () => SearchViewFind | null;
}
