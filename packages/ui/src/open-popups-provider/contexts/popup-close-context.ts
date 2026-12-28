import { createContext } from 'react';

/** Closes the popup of the nearest root, a submenu without the menu it opened from. */
export const PopupCloseContext = createContext<() => void>(() => undefined);
