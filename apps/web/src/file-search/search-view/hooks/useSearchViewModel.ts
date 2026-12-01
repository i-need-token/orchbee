import * as React from 'react';

import type { FileTextSearch, TextSearchState } from '../../text-search';
import { EMPTY_SEARCH_VIEW_BOXES, type SearchViewBoxes } from '../model/search-view-boxes';
import type { SearchViewModel } from '../model/SearchViewModel';
import type { SearchViews } from '../model/SearchViews';

interface SearchViewModelView extends SearchViewBoxes {
	/** The followed session's model; null without a session. */
	readonly model: SearchViewModel | null;
	readonly search: FileTextSearch | null;
	readonly state: TextSearchState | null;
}

function subscribeToNothing(): () => void {
	return () => undefined;
}

/** The followed session's model as it stands, whose search runs as the view shows and hides. */
export function useSearchViewModel(views: SearchViews, shown: boolean): SearchViewModelView {
	const model = React.useSyncExternalStore(views.subscribe, () => views.current);
	const search = model?.search ?? null;
	React.useEffect(() => {
		search?.setShown(shown);
		return () => search?.setShown(false);
	}, [search, shown]);
	const state = React.useSyncExternalStore(
		search === null ? subscribeToNothing : search.subscribe,
		() => search?.state ?? null,
	);
	const detailsShown = React.useSyncExternalStore(
		model === null ? subscribeToNothing : model.subscribe,
		() => model?.detailsShown ?? EMPTY_SEARCH_VIEW_BOXES.detailsShown,
	);
	const layout = React.useSyncExternalStore(
		model === null ? subscribeToNothing : model.subscribe,
		() => model?.layout ?? EMPTY_SEARCH_VIEW_BOXES.layout,
	);
	return {
		detailsShown,
		input: state?.input ?? EMPTY_SEARCH_VIEW_BOXES.input,
		layout,
		model,
		replace: state?.replace ?? EMPTY_SEARCH_VIEW_BOXES.replace,
		search,
		state,
	};
}
