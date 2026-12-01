import { useMemoizedFn } from '@orchbee/foundation/react';
import type { RefObject } from 'react';

import { useFileOverlayHostHandContentFocus } from '../../../../../contexts/file-overlay-host-store';
import { activeFileTab } from '../utils/activeFileTab';

/**
 * Gives the active tab's content the keys. The tab holds them until its content can take them, and
 * keeps them where the content cannot.
 */
export function useGiveActiveFileTabKeys(
	rowReference: RefObject<HTMLElement | null>,
	activeId: string | null,
): () => void {
	const handContentFocus = useFileOverlayHostHandContentFocus();
	return useMemoizedFn(() => {
		const row = rowReference.current;
		const tab = row === null ? null : activeFileTab(row);
		if (tab === null || activeId === null) return;
		tab.focus({ preventScroll: true });
		handContentFocus(activeId, tab);
	});
}
