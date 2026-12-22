import type { TabModel } from '@orchbee/tab-strip';

/**
 * Where what drops on an Area's content joins the Area's Tab row, as a boundary among its Tabs: right
 * after the Tab it shows, past the pinned Tabs and, for what joins no group, past that Tab's.
 */
export function placeAfterShownTab(
	{ activeTabId, tabs }: ReturnType<TabModel['getSnapshot']>,
	joinsGroup: boolean,
): number {
	const shown = tabs.findIndex((tab) => tab.id === activeTabId);
	if (shown === -1) return tabs.length;
	const group = tabs[shown]?.group ?? null;
	let place = shown + 1;
	if (!joinsGroup && group !== null) while (tabs[place]?.group === group) place += 1;
	return Math.max(place, tabs.filter((tab) => tab.pinned).length);
}
