import type { TextSearchInput } from '../../model';
import type { FileTextSearch, TextSearchPlace } from '../../text-search';
import type { SearchResultsTree } from '../model/SearchResultsTree';
import type { SearchTreeRow } from '../types/search-tree-item';

interface SearchPlaceOptions {
	/** The boxes the search was asked for with. */
	readonly input: TextSearchInput;
	readonly place: TextSearchPlace;
	readonly search: FileTextSearch;
	/** Receives the row gone to; null once the search ended without the place. */
	readonly settled: (row: SearchTreeRow | null) => void;
	readonly tree: SearchResultsTree;
}

/**
 * Goes to a place in the results of the search for `input` as soon as they show it. Other boxes end
 * it, as does the returned function.
 */
export function goToSearchPlace({
	input,
	place,
	search,
	settled,
	tree,
}: SearchPlaceOptions): () => void {
	let stop = (): void => undefined;
	const follow = (): void => {
		const { input: asked, missingFolder, phase, searched } = search.state;
		if (asked !== input) {
			stop();
			return;
		}
		// The search waits for the root before it starts.
		if (searched !== input && missingFolder === null) return;
		const row = tree.selectPlace(place);
		if (row === null && phase === 'searching') return;
		stop();
		settled(row);
	};
	stop = search.subscribe(follow);
	follow();
	return stop;
}
