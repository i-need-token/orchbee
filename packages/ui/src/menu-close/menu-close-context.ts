import { createContext } from 'react';

/** Closes the nearest Dropdown or Context Menu with its submenus; nothing outside a menu. */
export const MenuCloseContext = createContext<() => void>(() => undefined);
