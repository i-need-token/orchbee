import { useEffect } from 'react';

import type { FileTabs } from '../../../../../../../../model';
import { useUnsavedFileTabLists } from '../../../../../../../useUnsavedFileTabLists';
import {
	useFileOverlayHostChanges,
	useFileOverlayHostDispatch,
} from '../../../../../contexts/file-overlay-host-store';

/**
 * The row's tabs that list a file with unsaved edits. A preview that does stays, as VS Code pins one.
 */
export function useFileTabRowUnsavedLists({ previewId, tabs }: FileTabs): ReadonlySet<string> {
	const dispatch = useFileOverlayHostDispatch();
	const unsaved = useUnsavedFileTabLists(tabs, useFileOverlayHostChanges());
	const kept = previewId !== null && unsaved.has(previewId) ? previewId : null;
	useEffect(() => {
		if (kept !== null) dispatch({ id: kept, type: 'tab-kept' });
	}, [dispatch, kept]);
	return unsaved;
}
