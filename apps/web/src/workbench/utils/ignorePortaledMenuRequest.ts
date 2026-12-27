import type * as React from 'react';

/**
 * For a region whose empty part has a menu: a right click or a long press on what opened from inside
 * it, such as the menu of one of its rows, asks for no menu of the region's. That stands elsewhere in
 * the document, but React has its events pass through the region.
 */
export function ignorePortaledMenuRequest(
	event: React.SyntheticEvent<HTMLElement> & { readonly preventBaseUIHandler: () => void },
): void {
	const { currentTarget, target } = event;
	if (!(target instanceof Node) || !currentTarget.contains(target)) event.preventBaseUIHandler();
}
