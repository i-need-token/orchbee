import { useContext } from 'react';

import { PopupContainerContext } from './contexts/popup-container-context';

/** The container a portal of the primitives opens in under `PopupContainerProvider`. */
export function usePopupContainer(): HTMLElement | null | undefined {
	return useContext(PopupContainerContext);
}
