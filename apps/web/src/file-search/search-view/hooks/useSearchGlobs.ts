import { useMemoizedFn } from '@orchbee/foundation/react';
import type { RefObject } from 'react';

import { withSearchGlob } from '../../model';
import type { FileTextSearch } from '../../text-search';

interface SearchGlobsOptions {
	readonly search: FileTextSearch | null;
	readonly searchBoxReference: RefObject<HTMLTextAreaElement | null>;
	/** Shows files to include and files to exclude. */
	readonly showDetails: () => void;
}

type SearchGlobsBox = 'excludes' | 'includes';

export interface SearchGlobs {
	/** Adds a glob to files to include or exclude, unless it is named there already. */
	readonly addGlob: (box: SearchGlobsBox, glob: string) => void;
	/** Searches in the folders given as files to include; empty, in every file. */
	readonly searchInFolders: (includes: string) => void;
	/** Searches everywhere but in the folders given as files to exclude. */
	readonly searchOutsideOfFolders: (excludes: string) => void;
}

/**
 * What fills files to include and files to exclude from outside them, as VS Code's commands do. With
 * folders, Find in Folder and Restrict Search to Folder show the boxes, fill files to include and
 * focus the search box, and Exclude Folder from Search fills files to exclude the same way; without
 * any they empty files to include and select the search box's text. Include and Exclude File Type add
 * a glob to their box, show the boxes and search at once. Without a session there is nothing to fill,
 * and the search box just takes the keys.
 */
export function useSearchGlobs({
	search,
	searchBoxReference,
	showDetails,
}: SearchGlobsOptions): SearchGlobs {
	const focusSearchBox = (selects: boolean): void => {
		const box = searchBoxReference.current;
		box?.focus({ preventScroll: true });
		if (selects) box?.select();
	};
	const fill = (box: SearchGlobsBox, globs: string): void => {
		const fills = search !== null && globs !== '';
		if (fills) showDetails();
		if (search !== null) {
			const { input } = search.state;
			const next = fills ? { ...input, [box]: globs } : { ...input, includes: '' };
			if (next.excludes !== input.excludes || next.includes !== input.includes) {
				search.update(next, 'globs-typed');
			}
		}
		focusSearchBox(!fills);
	};
	const addGlob = useMemoizedFn((box: SearchGlobsBox, glob: string) => {
		if (search === null) return;
		const { input } = search.state;
		const globs = withSearchGlob(input[box], glob);
		if (globs === input[box]) return;
		showDetails();
		search.update({ ...input, [box]: globs }, 'now');
		focusSearchBox(false);
	});
	const searchInFolders = useMemoizedFn((includes: string) => fill('includes', includes));
	const searchOutsideOfFolders = useMemoizedFn((excludes: string) => fill('excludes', excludes));
	return { addGlob, searchInFolders, searchOutsideOfFolders };
}
