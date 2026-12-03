import { NEW_TAB_BUTTON_WIDTH, NEW_TAB_MENU_EXTRA_WIDTH } from './layout-constants';

/**
 * What the control after a horizontal strip's last Tab takes: the New Tab control, with its menu
 * button where it has one.
 */
export function horizontalControlsWidth({
	newTabButton,
	newTabMenu,
}: {
	readonly newTabButton: boolean;
	readonly newTabMenu: boolean;
}): number {
	return newTabButton ? NEW_TAB_BUTTON_WIDTH + (newTabMenu ? NEW_TAB_MENU_EXTRA_WIDTH : 0) : 0;
}
