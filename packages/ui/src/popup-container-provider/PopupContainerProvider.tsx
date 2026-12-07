import type { ReactNode } from 'react';

import { PopupContainerContext } from './contexts/popup-container-context';

interface PopupContainerProviderProps {
	readonly children: ReactNode;
	/** The element the popups open in, or null until it mounts, when they wait for it. */
	readonly container: HTMLElement | null;
}

/**
 * Opens every tooltip, hover card, menu, select, combobox and dialog below it in the tree in
 * `container` instead of the page's body, such as a window a page draws among its own content,
 * whose popups stay within its frame and keep its look.
 */
export function PopupContainerProvider({
	children,
	container,
}: PopupContainerProviderProps): ReactNode {
	return <PopupContainerContext value={container}>{children}</PopupContainerContext>;
}
