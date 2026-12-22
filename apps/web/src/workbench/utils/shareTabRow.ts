import { HORIZONTAL_STRIP_SPACE } from '@orchbee/tab-strip';

/** What a title action's button takes of a Tab row. */
const BUTTON = 28;
/** The row's ⋯ with the space after it. */
const MENU = 32;
/** Enough of the Tab beside the shown one to see that there are more. */
const NEXT_TAB = 56;
/** The shown Tab as narrow as it gets for the sake of +: its icon, a few letters, its close button. */
const CRAMPED_TAB = 96;
/** More buttons than any content has, for a row with room to spare. */
const EVERY_BUTTON = 16;

/** Which of a Tab row's controls find room beside its Tabs. The row's ⋯ has the others. */
export interface TabRowShare {
	/** +, which starts a Tab. */
	readonly newTab: boolean;
	/** ⌄ after it, which offers the other kinds. */
	readonly newTabMenu: boolean;
	/** How many buttons of what the shown Tab holds, the first of them first. */
	readonly titleActions: number;
}

/**
 * Shares out a Tab row's `width` between its Tabs and its controls. The shown Tab comes first, with
 * its name, its close button and part of the next Tab, then ⋯, +, ⌄ and the buttons of what the Tab
 * holds, so that a row that gets narrower puts these away from the last one on.
 */
export function shareTabRow(width: number, tabs: number): TabRowShare {
	const beside = width - MENU - HORIZONTAL_STRIP_SPACE.newTabButton;
	const spare = beside - HORIZONTAL_STRIP_SPACE.activeTab - (tabs > 1 ? NEXT_TAB : 0);
	const buttons = Math.floor((spare - HORIZONTAL_STRIP_SPACE.newTabMenuButton) / BUTTON);
	return {
		newTab: beside >= CRAMPED_TAB,
		newTabMenu: spare >= HORIZONTAL_STRIP_SPACE.newTabMenuButton,
		titleActions: Math.min(EVERY_BUTTON, Math.max(0, buttons)),
	};
}
