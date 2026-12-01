import type { TextSearchSeed } from '../../model';
import type { TextSearchPlace } from '../../text-search';

/**
 * What the Search view is asked for as it shows: Find in Files fills the search box from its seed,
 * if any, Replace in Files also opens the replace box, Find in Folder fills files to include, Focus
 * Next or Previous Search Result opens the next match, and Quick Open's Open in Search View goes on
 * with the text it found, as VS Code's do.
 */
export type SearchViewFind =
	| {
			readonly kind: 'files';
			/** Replace in Files, which opens the replace box. */
			readonly replace: boolean;
			readonly seed: TextSearchSeed | null;
	  }
	| { readonly includes: string; readonly kind: 'folders' }
	| { readonly direction: 'next' | 'previous'; readonly kind: 'result' }
	| {
			/** Where to go in its results; null for the search box. */
			readonly at: TextSearchPlace | null;
			readonly kind: 'text';
			/** Whether the match gone to opens; otherwise the results take the keys. */
			readonly open: boolean;
			readonly pattern: string;
	  };

/** The latest ask, which the view takes once, as soon as it can search. */
export interface SearchViewFindRequest {
	/** The ask no view has taken yet, which only the first call returns; null after it. */
	readonly take: () => SearchViewFind | null;
}
