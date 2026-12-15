/** A tab's width bounds: equal shares of the row, as an editor's tabs share a title bar. */
const CONTENT_TAB_MAX_WIDTH_PX = 200;
/**
 * Below this width tabs leave the row rather than shrink further: 8 px insets, the 14 px glyph, the
 * 6 px gap, 42 px of name and the close button's 26 px.
 */
const CONTENT_TAB_MIN_WIDTH_PX = 96;
/** The narrowest a tab left beside the overflow button gets: its glyph and the insets around it. */
const CONTENT_TAB_GLYPH_WIDTH_PX = 32;
/** Below this width the shown tab drops its close button too: the glyph, the button and insets. */
const CONTENT_TAB_SHOWN_CLOSE_MIN_WIDTH_PX = 56;
/** The button that lists all contents, which fits "99 more" and its Chinese copy. */
const CONTENT_TABS_OVERFLOW_WIDTH_PX = 80;

export interface PanelContentTabsLayout {
	/** Whether a tab other than the shown one is wide enough for its close button. */
	readonly closable: boolean;
	/** The positions, in the Panel's order, that left the row; the overflow button lists every one. */
	readonly hidden: readonly number[];
	readonly itemWidth: number;
	/** The positions on the row, in the Panel's order. */
	readonly shown: readonly number[];
	/** Whether the shown content's tab keeps its close button, which it does longest. */
	readonly shownClosable: boolean;
}

/**
 * How a Panel's content tabs share its title bar. Each tab takes an equal share up to 200 px, and
 * names shorten as the shares shrink. Below 96 px the trailing tabs leave the row for the button that
 * lists all contents, and those left share what it leaves; the tab of the shown content always
 * stays. A width not yet measured is treated as unlimited.
 */
export function layoutPanelContentTabs(
	rowWidth: number | null,
	count: number,
	shownPosition: number,
): PanelContentTabsLayout {
	const all = Array.from({ length: count }, (_, position) => position);
	const share = rowWidth === null ? CONTENT_TAB_MAX_WIDTH_PX : Math.floor(rowWidth / count);
	if (rowWidth === null || share >= CONTENT_TAB_MIN_WIDTH_PX) {
		return {
			closable: true,
			hidden: [],
			itemWidth: Math.min(share, CONTENT_TAB_MAX_WIDTH_PX),
			shown: all,
			shownClosable: true,
		};
	}
	const room = rowWidth - CONTENT_TABS_OVERFLOW_WIDTH_PX;
	const kept = Math.max(Math.floor(room / CONTENT_TAB_MIN_WIDTH_PX), 1);
	const shown = all.slice(0, kept);
	if (shownPosition >= kept) shown[shown.length - 1] = shownPosition;
	const visible = new Set(shown);
	const itemWidth = Math.min(
		Math.max(Math.floor(room / shown.length), CONTENT_TAB_GLYPH_WIDTH_PX),
		CONTENT_TAB_MAX_WIDTH_PX,
	);
	return {
		closable: itemWidth >= CONTENT_TAB_MIN_WIDTH_PX,
		hidden: all.filter((position) => !visible.has(position)),
		itemWidth,
		shown,
		shownClosable: itemWidth >= CONTENT_TAB_SHOWN_CLOSE_MIN_WIDTH_PX,
	};
}
