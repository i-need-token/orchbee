import * as React from 'react';

import type { FileWorkspaceSession } from '../../../file-session';
import { seedTextSearchInput, type TextSearchInput } from '../../model';
import type { FileTextSearch } from '../../text-search';
import type { SearchViewFindRequest } from '../types/search-view-find';

interface SearchFindOptions {
	readonly find: SearchViewFindRequest | null;
	readonly search: FileTextSearch | null;
	readonly searchBoxReference: React.RefObject<HTMLInputElement | null>;
	readonly session: FileWorkspaceSession | null;
	/** Shows files to include and files to exclude, which Find in Folder fills. */
	readonly showDetails: () => void;
}

function sameInput(one: TextSearchInput, other: TextSearchInput): boolean {
	return (
		one.caseSensitive === other.caseSensitive &&
		one.excludes === other.excludes &&
		one.includes === other.includes &&
		one.pattern === other.pattern &&
		one.regex === other.regex &&
		one.useExcludeSettings === other.useExcludeSettings &&
		one.wholeWord === other.wholeWord
	);
}

/**
 * Takes the latest Find in Files or Find in Folder ask as soon as the view can search, as VS Code's
 * Search view takes them. Find in Files fills the search box from its seed, which searches as typing
 * would, and focuses the box with its text selected. Find in Folder with folders shows files to
 * include and fills it with them, and focuses the search box; without any, it empties files to
 * include and selects the search box's text. Without a session there is nothing to fill, and the
 * search box just takes the keys.
 */
export function useSearchFind({
	find,
	search,
	searchBoxReference,
	session,
	showDetails,
}: SearchFindOptions): void {
	React.useLayoutEffect(() => {
		// The search over a new session is built after its first render, which the ask waits for.
		if (find === null || (search === null && session !== null)) return;
		const ask = find.take();
		if (ask === null) return;
		const box = searchBoxReference.current;
		let select = true;
		if (search !== null) {
			const { input } = search.state;
			if (ask.kind === 'files') {
				const next = ask.seed === null ? input : seedTextSearchInput(input, ask.seed);
				if (!sameInput(next, input)) search.update(next, 'pattern-typed');
				// The box would show the new text only as the view renders again, and that would
				// drop the selection made below, so it takes the text now.
				if (box !== null) box.value = next.pattern;
			} else {
				if (ask.includes !== '') {
					showDetails();
					select = false;
				}
				if (ask.includes !== input.includes) {
					search.update({ ...input, includes: ask.includes }, 'globs-typed');
				}
			}
		}
		box?.focus({ preventScroll: true });
		if (select) box?.select();
	}, [find, search, searchBoxReference, session, showDetails]);
}
