import {
	createTypedActionRuntime,
	type ActionRuntime,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import * as React from 'react';

import type { FileSearchActionCatalog } from '../../../file-search-actions';

/** Where the view's Actions register and run. */
export interface SearchActions {
	/** The adapter the view's Actions register through, which alone runs them. */
	readonly runtime: TypedActionRuntime<FileSearchActionCatalog>;
	/** The view's own Action scope, where its keys and its results' menu resolve too. */
	readonly scope: ActionScope;
}

/** The view's own Action scope inside `actionScope`, and the adapter its Actions register through. */
export function useSearchActions(
	actionRuntime: ActionRuntime,
	actionScope: ActionScope,
): SearchActions {
	return React.useMemo(
		() => ({
			runtime: createTypedActionRuntime<FileSearchActionCatalog>(actionRuntime),
			scope: actionRuntime.createScope('file-search', actionScope),
		}),
		[actionRuntime, actionScope],
	);
}
