import { useLayoutEffect, type RefObject } from 'react';

import {
	useFileOverlayHostFocusRequest,
	useFileOverlayHostHandContentFocus,
} from '../../../../../contexts/file-overlay-host-store';
import { activeFileTab } from '../utils/activeFileTab';

/**
 * Gives the active tab's content the keys when asked, as VS Code focuses the editor it opens from
 * the quick input: once the row shows the tab the ask follows, or as the row first shows when the ask
 * opened the overlay. The tab holds the keys until its content can take them, and keeps them where
 * the content cannot. A row that `shown` says is hidden, as in picture-in-picture, takes no ask.
 */
export function useFileTabFocusRequest(
	rowReference: RefObject<HTMLElement | null>,
	shown: boolean,
	activeId: string | null,
): void {
	const focusRequest = useFileOverlayHostFocusRequest();
	const handContentFocus = useFileOverlayHostHandContentFocus();
	useLayoutEffect(() => {
		const row = rowReference.current;
		if (!shown || focusRequest.count === 0 || row === null || !focusRequest.take()) return;
		const tab = activeFileTab(row);
		if (tab === null || activeId === null) return;
		tab.focus({ preventScroll: true });
		handContentFocus(activeId, tab);
	}, [activeId, focusRequest, handContentFocus, rowReference, shown]);
}
