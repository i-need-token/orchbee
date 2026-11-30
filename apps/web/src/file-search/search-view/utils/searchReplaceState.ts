import type { TextSearchReplacement } from '../../model';
import type { FileTextSearch, TextSearchState } from '../../text-search';

/**
 * VS Code's replace state: active while the replace box shows over results where the view replaces,
 * and with text in the box, what the rows show replaces each match.
 */
export function searchReplaceState(
	search: FileTextSearch | null,
	state: TextSearchState | null,
): { readonly active: boolean; readonly replacement: TextSearchReplacement | null } {
	const active =
		search?.replaces === true && state !== null && state.replace.shown && state.fileCount > 0;
	return {
		active,
		replacement: active && state.replace.pattern !== '' ? state.replacement : null,
	};
}
