import type { ReactNode } from 'react';

import { PopupTopInsetContext } from './contexts/popup-top-inset-context';

interface PopupTopInsetProviderProps {
	readonly children: ReactNode;
	/** The band's height in CSS pixels, from the window's top edge. */
	readonly top: number;
}

/**
 * Keeps a band along the window's top edge clear of every menu, select and combobox popup below it
 * in the tree, such as the strip a desktop window's own controls draw over. A popup that would reach
 * into the band moves below it, and one too tall for the height left scrolls within it.
 */
export function PopupTopInsetProvider({ children, top }: PopupTopInsetProviderProps): ReactNode {
	return <PopupTopInsetContext value={top}>{children}</PopupTopInsetContext>;
}
