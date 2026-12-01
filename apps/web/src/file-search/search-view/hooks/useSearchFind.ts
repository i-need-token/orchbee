import * as React from 'react';

import type { FileWorkspaceSession } from '../../../file-session';
import { plainTextSearchInput, seedTextSearchInput, type TextSearchInput } from '../../model';
import type { FileTextSearch } from '../../text-search';
import type { SearchResultsTree } from '../model/SearchResultsTree';
import type { SearchTreeMatch } from '../types/search-tree-item';
import type { SearchViewFindRequest } from '../types/search-view-find';
import { goToSearchPlace } from '../utils/goToSearchPlace';

interface SearchFindOptions {
	readonly find: SearchViewFindRequest | null;
	/** Selects the next or previous match and opens it. */
	readonly openMatch: (direction: 'next' | 'previous') => void;
	/** Opens a match as a preview that leaves the keys where they are. */
	readonly openUnfocused: (item: SearchTreeMatch) => void;
	readonly replaceBoxReference: React.RefObject<HTMLTextAreaElement | null>;
	readonly search: FileTextSearch | null;
	readonly searchBoxReference: React.RefObject<HTMLTextAreaElement | null>;
	/** Searches in the folders given as files to include, as Find in Folder asks. */
	readonly searchInFolders: (includes: string) => void;
	readonly session: FileWorkspaceSession | null;
	readonly tree: SearchResultsTree | null;
	readonly treeReference: React.RefObject<HTMLDivElement | null>;
}

function focusBox(box: HTMLTextAreaElement | null): void {
	box?.focus({ preventScroll: true });
	box?.select();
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
 * Takes the latest Find in Files, Replace in Files, Find in Folder, Focus Search Result or Open in
 * Search View ask as soon as the view can search, as VS Code's Search view takes them. Find in Files
 * fills the search box from its seed, which searches as typing would, hides the replace box and
 * focuses the search box with its text selected; Replace in Files shows the replace box, which takes
 * the keys with its text selected when the seed filled the search box, where the view replaces.
 * Without a session there is nothing to fill, and the search box just takes the keys. Focus Search
 * Result opens a match and leaves the boxes alone. Open in Search View searches for Quick Open's text
 * as Quick Open did and goes to its place in the results, whose match opens while the keys stay where
 * they are, unless the ask opens none, or to the search box without one.
 */
export function useSearchFind({
	find,
	openMatch,
	openUnfocused,
	replaceBoxReference,
	search,
	searchBoxReference,
	searchInFolders,
	session,
	tree,
	treeReference,
}: SearchFindOptions): void {
	// The replace box an ask shows renders after the ask, which then gives it the keys.
	const replaceBoxPending = React.useRef(false);
	// Stops an ask that waits for its place in the results.
	const stopGoing = React.useRef<(() => void) | null>(null);
	React.useEffect(() => () => stopGoing.current?.(), []);
	React.useLayoutEffect(() => {
		// The search over a new session is built after its first render, which the ask waits for.
		if (find === null || (search === null && session !== null)) return;
		const ask = find.take();
		if (ask === null) return;
		replaceBoxPending.current = false;
		stopGoing.current?.();
		stopGoing.current = null;
		if (ask.kind === 'result') {
			openMatch(ask.direction);
			return;
		}
		if (ask.kind === 'folders') {
			searchInFolders(ask.includes);
			return;
		}
		const box = searchBoxReference.current;
		if (ask.kind === 'text' && search !== null) {
			const input = plainTextSearchInput(ask.pattern);
			search.update(input, 'now');
			if (box !== null) box.value = ask.pattern;
			if (ask.at !== null && tree !== null) {
				const { open } = ask;
				stopGoing.current = goToSearchPlace({
					input,
					place: ask.at,
					search,
					settled: (row) => {
						if (row === null) focusBox(searchBoxReference.current);
						else if (!open) treeReference.current?.focus({ preventScroll: true });
						else if (row.kind === 'match') openUnfocused(row);
					},
					tree,
				});
				return;
			}
		}
		if (ask.kind === 'files' && search !== null) {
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
				focusBox(replaceBox);
				return;
			}
		}
		focusBox(box);
	}, [
		find,
		openMatch,
		openUnfocused,
		replaceBoxReference,
		search,
		searchBoxReference,
		searchInFolders,
		session,
		tree,
		treeReference,
	]);
	React.useLayoutEffect(() => {
		const replaceBox = replaceBoxReference.current;
		if (!replaceBoxPending.current || replaceBox === null) return;
		replaceBoxPending.current = false;
		focusBox(replaceBox);
	});
}
