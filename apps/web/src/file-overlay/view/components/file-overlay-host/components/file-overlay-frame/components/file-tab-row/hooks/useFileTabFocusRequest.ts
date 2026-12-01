import { useLayoutEffect, type RefObject } from 'react';

import { useFileOverlayHostFocusRequest } from '../../../../../contexts/file-overlay-host-store';

/**
 * Gives the active tab's content the keys by `giveKeys` when asked, as VS Code focuses the editor it
 * opens from the quick input: once the row shows the tab the ask follows, or as the row first shows
 * when the ask opened the overlay. A row that `shown` says is hidden, as in picture-in-picture, takes
 * no ask.
 */
export function useFileTabFocusRequest(
	rowReference: RefObject<HTMLElement | null>,
	shown: boolean,
	activeId: string | null,
	giveKeys: () => void,
): void {
	const focusRequest = useFileOverlayHostFocusRequest();
	useLayoutEffect(() => {
		if (!shown || focusRequest.count === 0 || rowReference.current === null) return;
		if (focusRequest.take()) giveKeys();
	}, [activeId, focusRequest, giveKeys, rowReference, shown]);
}
