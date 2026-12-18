import type { TabModel } from '@orchbee/tab-strip';

import type { TabRowItemBox } from './measureTabRow';

type TabRowSnapshot = ReturnType<TabModel['getSnapshot']>;

/** A Tab, or a group's name and Tabs together, as the row shows it. */
interface RowSlot {
	/** The boundary a drop before the slot's middle takes. */
	readonly before: number;
	/** The boundary a drop after its middle takes. */
	readonly after: number;
	readonly left: number;
	readonly right: number;
}

/** Where a dropped Tab, or a dragged Tab Group, joins an Area's Tab row, as the Server places it. */
export interface TabRowTabDropPlace {
	/** The boundary among the row's Tabs it lands at; absent, at the end of its segment. */
	readonly index: number | undefined;
}

/**
 * Where a Tab, or a Tab Group, dropped at `clientX` among `boxes`, an Area's horizontal Tab row
 * measured as it shows `snapshot`, joins it. A group's name and Tabs stand as one, so it lands before or after the whole
 * group by the pointer's half, never inside it; past the last Tab it lands at the end. A pinned Tab
 * stays among the pinned Tabs and any other after them, as the Server keeps them.
 */
export function tabRowTabDropPlace(
	boxes: readonly TabRowItemBox[],
	snapshot: TabRowSnapshot,
	clientX: number,
	pinned: boolean,
): TabRowTabDropPlace {
	const slots = new Map<string, RowSlot>();
	for (const { groupId, left, right, tabId } of boxes) {
		const first = snapshot.tabs.findIndex((tab) =>
			tabId === undefined ? tab.group === groupId : tab.id === tabId,
		);
		const tab = snapshot.tabs[first];
		if (tab === undefined) continue;
		let last = first;
		if (tabId === undefined) while (snapshot.tabs[last + 1]?.group === groupId) last += 1;
		const key = tab.group ?? tab.id;
		const slot = slots.get(key);
		slots.set(key, {
			after: Math.max(slot?.after ?? 0, last + 1),
			before: Math.min(slot?.before ?? first, first),
			left: Math.min(slot?.left ?? left, left),
			right: Math.max(slot?.right ?? right, right),
		});
	}
	const sorted = [...slots.values()].sort((a, b) => a.left - b.left);
	const pinnedCount = snapshot.tabs.findIndex((tab) => !tab.pinned);
	const segment = pinnedCount === -1 ? snapshot.tabs.length : pinnedCount;
	const slot = sorted.find((candidate) => candidate.right > clientX);
	if (slot === undefined) return { index: undefined };
	const boundary = clientX < (slot.left + slot.right) / 2 ? slot.before : slot.after;
	// A Tab kept on the pinned Tabs' side of their boundary lands at it.
	if (pinned ? boundary > segment : boundary < segment) return { index: segment };
	return { index: boundary };
}
