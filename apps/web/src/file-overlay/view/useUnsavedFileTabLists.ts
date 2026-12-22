import { useMemo, useSyncExternalStore } from 'react';

import { unsavedListedTabs, type FileTab } from '../model';
import type { FileOverlayChanges } from './file-overlay-contract';

/** No path, and so no tab's id, holds it. */
const ID_SEPARATOR = '\0';

/**
 * The tabs that list a file with unsaved edits, as VS Code's tab of a multi-diff shows it unsaved.
 */
export function useUnsavedFileTabLists(
	tabs: readonly FileTab[],
	changes: FileOverlayChanges | null,
): ReadonlySet<string> {
	const subscribe = useMemo(() => {
		// Without unsaved edits no list has any to show, so none is read for its tab's mark.
		const listing = tabs.some(({ unsaved }) => unsaved)
			? tabs.filter(({ input }) => input.kind === 'multi-diff')
			: [];
		const lists = listing.flatMap((tab) => changes?.list(tab) ?? []);
		return (listener: () => void): (() => void) => {
			const stops = lists.map((list) => list.subscribe(listener));
			return () => {
				for (const stop of stops) stop();
			};
		};
	}, [changes, tabs]);
	// The ids as one text, which stays the same until one of them changes.
	const ids = useSyncExternalStore(subscribe, () =>
		tabs
			.filter((tab) => unsavedListedTabs(tab, tabs, changes).size > 0)
			.map(({ id }) => id)
			.join(ID_SEPARATOR),
	);
	return useMemo(() => new Set(ids.split(ID_SEPARATOR)), [ids]);
}
