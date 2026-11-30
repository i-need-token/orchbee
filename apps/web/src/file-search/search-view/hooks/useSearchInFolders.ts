import { useMemoizedFn } from '@orchbee/foundation/react';
import type { RefObject } from 'react';

import type { FileTextSearch } from '../../text-search';

interface SearchInFoldersOptions {
	readonly search: FileTextSearch | null;
	readonly searchBoxReference: RefObject<HTMLInputElement | null>;
	/** Shows files to include and files to exclude. */
	readonly showDetails: () => void;
}

/**
 * VS Code's `searchInFolders`, for Find in Folder and Restrict Search to Folder: with folders it
 * shows files to include, fills it with them and focuses the search box; without any it empties
 * files to include and selects the search box's text. Without a session there is nothing to fill,
 * and the search box just takes the keys.
 */
export function useSearchInFolders({
	search,
	searchBoxReference,
	showDetails,
}: SearchInFoldersOptions): (includes: string) => void {
	return useMemoizedFn((includes: string) => {
		const fills = search !== null && includes !== '';
		if (fills) showDetails();
		if (search !== null && includes !== search.state.input.includes) {
			search.update({ ...search.state.input, includes }, 'globs-typed');
		}
		const box = searchBoxReference.current;
		box?.focus({ preventScroll: true });
		if (!fills) box?.select();
	});
}
