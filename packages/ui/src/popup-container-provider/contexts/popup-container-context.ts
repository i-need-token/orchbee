import { createContext } from 'react';

/**
 * The element popups open in: the page's body while undefined, as by default, and none yet while
 * null, until the element mounts.
 */
export const PopupContainerContext = createContext<HTMLElement | null | undefined>(undefined);
