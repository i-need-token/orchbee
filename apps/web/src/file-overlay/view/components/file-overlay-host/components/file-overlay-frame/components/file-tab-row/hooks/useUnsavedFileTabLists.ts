import { useEffect, useMemo, useSyncExternalStore } from 'react';

import { unsavedListedTabs, type FileTabs } from '../../../../../../../../model';
import {
	useFileOverlayHostChanges,
	useFileOverlayHostDispatch,
} from '../../../../../contexts/file-overlay-host-store';

/** No path, and so no tab's id, holds it. */
const ID_SEPARATOR = '\0';

const subscribeToNothing = (): (() => void) => () => undefined;

/**
 * The tabs that list a file with unsaved edits, as VS Code's tab of a multi-diff shows it unsaved. A
 * preview that does stays, as VS Code pins one.
 */
export function useUnsavedFileTabLists({ previewId, tabs }: FileTabs): ReadonlySet<string> {
	const changes = useFileOverlayHostChanges();
	const dispatch = useFileOverlayHostDispatch();
	// The ids as one text, which stays the same until one of them changes.
	const ids = useSyncExternalStore(changes?.subscribe ?? subscribeToNothing, () =>
		tabs
			.filter(({ input }) => unsavedListedTabs(input, tabs, changes).size > 0)
			.map(({ id }) => id)
			.join(ID_SEPARATOR),
	);
	const unsaved = useMemo(() => new Set(ids.split(ID_SEPARATOR)), [ids]);
	const kept = previewId !== null && unsaved.has(previewId) ? previewId : null;
	useEffect(() => {
		if (kept !== null) dispatch({ id: kept, type: 'tab-kept' });
	}, [dispatch, kept]);
	return unsaved;
}
