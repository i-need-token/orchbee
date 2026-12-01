import { useMemo, useSyncExternalStore } from 'react';

import { unsavedListedTabs, type FileTab } from '../model';
import type { FileOverlayChanges } from './file-overlay-contract';

/** No path, and so no tab's id, holds it. */
const ID_SEPARATOR = '\0';

const subscribeToNothing = (): (() => void) => () => undefined;

/**
 * The tabs that list a file with unsaved edits, as VS Code's tab of a multi-diff shows it unsaved.
 */
export function useUnsavedFileTabLists(
	tabs: readonly FileTab[],
	changes: FileOverlayChanges | null,
): ReadonlySet<string> {
	// The ids as one text, which stays the same until one of them changes.
	const ids = useSyncExternalStore(changes?.subscribe ?? subscribeToNothing, () =>
		tabs
			.filter(({ input }) => unsavedListedTabs(input, tabs, changes).size > 0)
			.map(({ id }) => id)
			.join(ID_SEPARATOR),
	);
	return useMemo(() => new Set(ids.split(ID_SEPARATOR)), [ids]);
}
