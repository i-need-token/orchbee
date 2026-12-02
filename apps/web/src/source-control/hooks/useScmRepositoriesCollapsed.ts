import * as React from 'react';

import type { SourceControlModel } from '../model/SourceControlModel';

function subscribeToNothing(): () => void {
	return () => undefined;
}

/**
 * Whether the row of every repository Changes shows is collapsed, as the rows expand and collapse,
 * which decides between VS Code's Collapse All Repositories and Expand All Repositories.
 */
export function useScmRepositoriesCollapsed(model: SourceControlModel | null): boolean {
	const subscribe = React.useMemo(
		() => (model === null ? subscribeToNothing : model.changes.subscribe.bind(model.changes)),
		[model],
	);
	return React.useSyncExternalStore(subscribe, () => model?.repositoriesCollapsed() ?? false);
}
