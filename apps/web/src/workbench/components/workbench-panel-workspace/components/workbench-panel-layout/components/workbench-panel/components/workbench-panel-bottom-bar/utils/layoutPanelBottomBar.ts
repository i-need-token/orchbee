/** An item's width bounds, as browser Tabs share a strip. */
const BOTTOM_BAR_ITEM_MAX_WIDTH_PX = 164;
const BOTTOM_BAR_ITEM_MIN_WIDTH_PX = 22;
/**
 * Below this width an item drops its name, keeping its glyph and unread dot: 38 px of name after
 * the item's 8 px insets, its 14 px glyph and the 6 px gap.
 */
const BOTTOM_BAR_ITEM_NAME_MIN_WIDTH_PX = 74;
/**
 * Below this width a child item drops its close button, before its name: 48 px of name beside the
 * glyph and the button's 26 px.
 */
const BOTTOM_BAR_ITEM_CLOSE_MIN_WIDTH_PX = 102;
/**
 * Below this width the shown child's item drops its close button too: its 14 px glyph, the button's
 * 26 px and an 8 px inset. Above it the shown item keeps the button, as a Tab strip's current Tab
 * does, giving up its name first.
 */
const BOTTOM_BAR_SHOWN_ITEM_CLOSE_MIN_WIDTH_PX = 48;
/** The `+N` item's width, `--ob-ref-size-control-lg`. */
const BOTTOM_BAR_OVERFLOW_WIDTH_PX = 36;
/** + alone, `--ob-ref-size-control-sm`, and + with ⌄ after it, as the Tab strip's + ⌄. */
const BOTTOM_BAR_ADD_WIDTH_PX = { button: 28, none: 0, split: 56 } as const;
/** The gap between the bar's items, `--ob-ref-space-0-5`. */
const BOTTOM_BAR_GAP_PX = 2;
/** The divider after the main item, `--ob-ref-border-width-default`. */
const BOTTOM_BAR_DIVIDER_WIDTH_PX = 1;

/** What follows the last item: nothing, + alone, or + with ⌄ after it. */
export type PanelBottomBarAddControl = keyof typeof BOTTOM_BAR_ADD_WIDTH_PX;

export interface PanelBottomBarLayout {
	/** Whether each child item is wide enough for its close button. */
	readonly closable: boolean;
	/** Whether the shown child's item keeps its close button, which it does down to 48 px. */
	readonly shownClosable: boolean;
	/** The positions, in canonical order, that leave the bar for the `+N` item. */
	readonly hidden: readonly number[];
	readonly itemWidth: number;
	/** Whether each item is wide enough for its name beside its glyph. */
	readonly named: boolean;
	/** The positions on the bar, in canonical order. */
	readonly shown: readonly number[];
}

/**
 * How a bottom bar's items share its width: the main item at position 0, the divider after it,
 * then the child items. Each item takes an equal share between 22 px and 164 px. When even glyphs do
 * not fit, the trailing items leave the bar for a `+N` item; the main item and the shown terminal's
 * item always stay. The + control, where the bar has one, follows the last item. A width not yet
 * measured is treated as unlimited.
 */
export function layoutPanelBottomBar(
	barWidth: number | null,
	count: number,
	shownPosition: number,
	addControl: PanelBottomBarAddControl,
): PanelBottomBarLayout {
	const addWidth = BOTTOM_BAR_ADD_WIDTH_PX[addControl];
	const layout = shareBottomBar(
		barWidth === null ? null : barWidth - (addWidth === 0 ? 0 : addWidth + BOTTOM_BAR_GAP_PX),
		count,
		shownPosition,
	);
	return {
		...layout,
		closable: layout.itemWidth >= BOTTOM_BAR_ITEM_CLOSE_MIN_WIDTH_PX,
		named: layout.itemWidth >= BOTTOM_BAR_ITEM_NAME_MIN_WIDTH_PX,
		shownClosable: layout.itemWidth >= BOTTOM_BAR_SHOWN_ITEM_CLOSE_MIN_WIDTH_PX,
	};
}

function shareBottomBar(
	width: number | null,
	count: number,
	shownPosition: number,
): Omit<PanelBottomBarLayout, 'closable' | 'named' | 'shownClosable'> {
	const all = Array.from({ length: count }, (_, position) => position);
	if (width === null) {
		return { hidden: [], itemWidth: BOTTOM_BAR_ITEM_MAX_WIDTH_PX, shown: all };
	}
	// Items, the divider and a gap between each neighbor.
	const share = Math.floor(
		(width - BOTTOM_BAR_DIVIDER_WIDTH_PX - BOTTOM_BAR_GAP_PX * count) / Math.max(count, 1),
	);
	if (share >= BOTTOM_BAR_ITEM_MIN_WIDTH_PX) {
		return { hidden: [], itemWidth: Math.min(share, BOTTOM_BAR_ITEM_MAX_WIDTH_PX), shown: all };
	}
	const capacity = Math.floor(
		(width - BOTTOM_BAR_DIVIDER_WIDTH_PX - BOTTOM_BAR_GAP_PX - BOTTOM_BAR_OVERFLOW_WIDTH_PX) /
			(BOTTOM_BAR_ITEM_MIN_WIDTH_PX + BOTTOM_BAR_GAP_PX),
	);
	const kept = Math.max(capacity, shownPosition === 0 ? 1 : 2);
	const shown = all.slice(0, kept);
	if (shownPosition >= kept) shown[shown.length - 1] = shownPosition;
	const visible = new Set(shown);
	return {
		hidden: all.filter((position) => !visible.has(position)),
		itemWidth: BOTTOM_BAR_ITEM_MIN_WIDTH_PX,
		shown,
	};
}
