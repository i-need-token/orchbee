import { flushSync } from 'react-dom';

import type { WorkbenchQuickPickViewport } from '../../../model/WorkbenchQuickPickViewport';

/**
 * The item a page key makes active, as VS Code's list pages: the last or the first item that shows
 * whole, or, when that one or one past it is active already, the one that does after the list
 * scrolled by its height. Null where the list scrolls no further.
 */
export function quickPickPageItem(
	viewport: WorkbenchQuickPickViewport,
	direction: 'next' | 'previous',
): string | null {
	const { activeIndex, height, scrollTop } = viewport;
	const shown = viewport.outermostShown(direction);
	const reached =
		activeIndex >= 0 && (direction === 'next' ? activeIndex >= shown : activeIndex <= shown);
	if (shown >= 0 && !reached) return viewport.itemAt(shown);
	// What the list scrolls to is drawn and measured before its outermost item is told.
	flushSync(() => viewport.scrollBy(direction === 'next' ? height : -height));
	return viewport.scrollTop === scrollTop
		? null
		: viewport.itemAt(viewport.outermostShown(direction));
}
