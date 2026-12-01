import { useMemo, useSyncExternalStore } from 'react';

import type { OpenEditorsList } from '../model/OpenEditorsList';

function subscribeToNothing(): () => void {
	return () => undefined;
}

/** How many tabs the list shows. */
export function useOpenEditorsCount(list: OpenEditorsList | null): number {
	const subscribe = useMemo(
		() =>
			list === null
				? subscribeToNothing
				: (listener: () => void): (() => void) => list.tree.subscribe(listener),
		[list],
	);
	return useSyncExternalStore(subscribe, () => list?.tree.rowCount ?? 0);
}
