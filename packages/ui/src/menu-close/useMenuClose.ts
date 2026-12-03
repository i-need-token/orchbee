import { useContext } from 'react';

import { MenuCloseContext } from './menu-close-context';

/**
 * Closes the menu a row belongs to, as choosing a command does, for a submenu trigger that also runs
 * a command of its own on a press.
 */
export function useMenuClose(): () => void {
	return useContext(MenuCloseContext);
}
