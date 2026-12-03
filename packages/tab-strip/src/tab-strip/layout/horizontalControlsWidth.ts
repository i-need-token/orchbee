import {
	HORIZONTAL_CONTROL_GAP,
	NEW_TAB_BUTTON_WIDTH,
	NEW_TAB_MENU_EXTRA_WIDTH,
} from './layout-constants';

/**
 * What the controls after a horizontal strip's last Tab take: the New Tab control, with its menu
 * button where it has one, then the host's single-Tab actions.
 */
export function horizontalControlsWidth({
	newTabButton,
	newTabMenu,
	singleTabActionsWidth,
}: {
	readonly newTabButton: boolean;
	readonly newTabMenu: boolean;
	/** Zero while the single-Tab actions do not show. */
	readonly singleTabActionsWidth: number;
}): number {
	const newTab = newTabButton
		? NEW_TAB_BUTTON_WIDTH + (newTabMenu ? NEW_TAB_MENU_EXTRA_WIDTH : 0)
		: 0;
	if (singleTabActionsWidth === 0) return newTab;
	return newTab + (newTab === 0 ? 0 : HORIZONTAL_CONTROL_GAP) + singleTabActionsWidth;
}
