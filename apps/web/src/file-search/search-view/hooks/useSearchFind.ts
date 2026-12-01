import * as React from 'react';

import type { FileWorkspaceSession } from '../../../file-session';
import { seedTextSearchInput, type TextSearchInput } from '../../model';
import type { FileTextSearch } from '../../text-search';
import type { SearchViewFindRequest } from '../types/search-view-find';

interface SearchFindOptions {
	readonly find: SearchViewFindRequest | null;
	/** Selects the next or previous match and opens it. */
	readonly openMatch: (direction: 'next' | 'previous') => void;
	readonly replaceBoxReference: React.RefObject<HTMLTextAreaElement | null>;
	readonly search: FileTextSearch | null;
	readonly searchBoxReference: React.RefObject<HTMLTextAreaElement | null>;
	/** Searches in the folders given as files to include, as Find in Folder asks. */
	readonly searchInFolders: (includes: string) => void;
	readonly session: FileWorkspaceSession | null;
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
 * Takes the latest Find in Files, Replace in Files, Find in Folder or Focus Search Result ask as
 * soon as the view can search, as VS Code's Search view takes them. Find in Files fills the search
 * box from its seed, which searches as typing would, hides the replace box and focuses the search box
 * with its text selected; Replace in Files shows the replace box, which takes the keys with its text
 * selected when the seed filled the search box, where the view replaces. Without a session there is
 * nothing to fill, and the search box just takes the keys. Focus Search Result opens a match and
 * leaves the boxes alone.
 */
export function useSearchFind({
	find,
	openMatch,
	replaceBoxReference,
	search,
	searchBoxReference,
	searchInFolders,
	session,
}: SearchFindOptions): void {
	// The replace box an ask shows renders after the ask, which then gives it the keys.
	const replaceBoxPending = React.useRef(false);
	React.useLayoutEffect(() => {
		// The search over a new session is built after its first render, which the ask waits for.
		if (find === null || (search === null && session !== null)) return;
		const ask = find.take();
		if (ask === null) return;
		replaceBoxPending.current = false;
		if (ask.kind === 'result') {
			openMatch(ask.direction);
			return;
		}
		if (ask.kind === 'folders') {
			searchInFolders(ask.includes);
			return;
		}
		const box = searchBoxReference.current;
		if (search !== null) {
			const { input, replace } = search.state;
			const next = ask.seed === null ? input : seedTextSearchInput(input, ask.seed);
			if (!sameInput(next, input)) search.update(next, 'pattern-typed');
			// The box would show the new text only as the view renders again, and that would
			// drop the selection made below, so it takes the text now.
			if (box !== null) box.value = next.pattern;
			if (replace.shown !== ask.replace) search.setReplace({ ...replace, shown: ask.replace });
			if (ask.replace && ask.seed !== null && search.replaces) {
				const replaceBox = replaceBoxReference.current;
				if (replaceBox === null) {
					replaceBoxPending.current = true;
					return;
				}
				replaceBox.focus({ preventScroll: true });
				replaceBox.select();
				return;
			}
		}
		box?.focus({ preventScroll: true });
		box?.select();
	}, [find, openMatch, replaceBoxReference, search, searchBoxReference, searchInFolders, session]);
	React.useLayoutEffect(() => {
		const replaceBox = replaceBoxReference.current;
		if (!replaceBoxPending.current || replaceBox === null) return;
		replaceBoxPending.current = false;
		replaceBox.focus({ preventScroll: true });
		replaceBox.select();
	});
}
