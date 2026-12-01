import * as React from 'react';

import type { VirtualTreeModel } from '../../virtual-tree';

function subscribeToNothing(): () => void {
	return () => undefined;
}

/** How many rows a tree shows, as its rows come, go, expand and collapse. */
export function useTreeRowCount<K, T>(model: VirtualTreeModel<K, T> | null): number {
	const subscribe = React.useMemo(
		() => (model === null ? subscribeToNothing : model.subscribe.bind(model)),
		[model],
	);
	return React.useSyncExternalStore(subscribe, () => model?.rowCount ?? 0);
}
