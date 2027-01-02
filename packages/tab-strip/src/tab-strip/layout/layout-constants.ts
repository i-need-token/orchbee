/**
 * Non-touch layout constants consumed by the tabs source tree.
 * Values mirror chrome/browser/ui/layout_constants.cc.
 */
export const LAYOUT_CONSTANTS = {
	tabHeight: 35,
	tabStripHeight: 36,
	tabStripPadding: 6,
	tabstripToolbarOverlap: 1,
	verticalTabCornerRadius: 8,
	verticalTabHeight: 30,
	verticalTabPinnedHeight: 32,
	verticalTabMinWidth: 32,
	verticalTabStripHorizontalPadding: 12,
	verticalTabStripUncollapsedVerticalPadding: 12,
	verticalTabStripCollapsedVerticalPadding: 8,
	verticalTabPinnedBorderThickness: 1,
	verticalTabStripButtonIconSize: 20,
	verticalTabStripNewTabButtonSize: 32,
	verticalTabStripCollapsedWidth: 56,
	verticalTabStripUncollapsedMinWidth: 126,
	verticalTabStripUncollapsedMaxWidth: 400,
} as const;

/** The horizontal strip's +, alone or with its New Tab menu button after it. */
export const NEW_TAB_BUTTON_WIDTH = 28;
/** The gap between + and the menu button, each a tile of its own. */
const NEW_TAB_MENU_BUTTON_GAP = 2;
const NEW_TAB_MENU_BUTTON_WIDTH = 20;
/** Where the menu button starts, from where + does. */
export const NEW_TAB_MENU_BUTTON_OFFSET = NEW_TAB_BUTTON_WIDTH + NEW_TAB_MENU_BUTTON_GAP;
/** What the menu button takes beyond + alone, which the Tabs also leave room for. */
export const NEW_TAB_MENU_EXTRA_WIDTH = NEW_TAB_MENU_BUTTON_GAP + NEW_TAB_MENU_BUTTON_WIDTH;
/** Where the first Tab's surface starts, and the New Tab control of a strip without a Tab. */
export const HORIZONTAL_FIRST_SURFACE_START = 11;
/** The gap before the New Tab control, after the last Tab. */
export const HORIZONTAL_CONTROL_GAP = 4;
/** What the horizontal strip keeps free after its last control. */
export const HORIZONTAL_CONTROLS_END_SPACE = 10;
