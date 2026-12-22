import {
	HORIZONTAL_CONTROL_GAP,
	HORIZONTAL_CONTROLS_END_SPACE,
	NEW_TAB_BUTTON_WIDTH,
	NEW_TAB_MENU_EXTRA_WIDTH,
} from '../layout/layout-constants';
import { TAB_SIZE } from './tab-strip-internals';

/** What the parts of a horizontal strip take of its row, for a host that shares the row out. */
export const HORIZONTAL_STRIP_SPACE = {
	/** The active Tab at its narrowest, with a readable title and its close button. */
	activeTab: TAB_SIZE.minActiveWidth,
	/** + with the space around it. */
	newTabButton: HORIZONTAL_CONTROL_GAP + NEW_TAB_BUTTON_WIDTH + HORIZONTAL_CONTROLS_END_SPACE,
	/** What the New Tab menu's button after it adds. */
	newTabMenuButton: NEW_TAB_MENU_EXTRA_WIDTH,
} as const;
