import * as React from 'react';

import type { FileBarModule } from '../../file-bar';
import type { SearchViews, SearchViewsOptions } from '../../file-search';
import type { WorkbenchFileBarView } from './useWorkbenchFileBar';

interface UseWorkbenchSearchViewsOptions extends Omit<SearchViewsOptions, 'changedFiles'> {
	readonly workspaceIds: ReadonlySet<string>;
}

/**
 * The window's Search view from the load of the File Bar's chunk on, following the session the File
 * Bar holds whether or not it shows, as VS Code keeps its Search view while its side bar hides.
 */
export function useWorkbenchSearchViews(
	search: WorkbenchFileBarView['search'],
	{ fileOperations, openTexts, storage, workspaceIds }: UseWorkbenchSearchViewsOptions,
): SearchViews | null {
	const create: FileBarModule['createSearchViews'] | null = search?.createViews ?? null;
	const files = search?.files ?? null;
	const session = search?.session ?? null;
	const views = React.useMemo(
		() => (create === null ? null : create({ fileOperations, openTexts, storage })),
		[create, fileOperations, openTexts, storage],
	);
	// Before the paint, so the view never shows another session's boxes and results.
	React.useLayoutEffect(() => {
		views?.follow(session, files);
	}, [files, session, views]);
	React.useLayoutEffect(() => () => views?.clear(), [views]);
	React.useEffect(() => {
		views?.retain(workspaceIds);
	}, [views, workspaceIds]);
	return views;
}
