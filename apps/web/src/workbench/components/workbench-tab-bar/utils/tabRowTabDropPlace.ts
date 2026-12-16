import type { TabModel } from '@orchbee/tab-strip';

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
	/** Where the boundary shows, in pixels from the row's start. */
	readonly inlineStart: number;
}

/**
 * Where a Tab, or a Tab Group, dropped at `clientX` on `row`, an Area's horizontal Tab row showing
 * `snapshot`, joins it. A group's name and Tabs stand as one, so it lands before or after the whole
 * group by the pointer's half, never inside it; past the last Tab it lands at the end. A pinned Tab
 * stays among the pinned Tabs and any other after them, as the Server keeps them.
 */
export function tabRowTabDropPlace(
	row: HTMLElement,
	snapshot: TabRowSnapshot,
	clientX: number,
	pinned: boolean,
): TabRowTabDropPlace {
	const rowLeft = row.getBoundingClientRect().left;
	const slots = new Map<string, RowSlot>();
	for (const element of row.querySelectorAll<HTMLElement>(
		'[role="tab"][data-tab-id], [data-tab-strip-group-header][data-group-id]',
	)) {
		const rect = element.getBoundingClientRect();
		if (rect.width <= 0) continue;
		const { groupId, tabId } = element.dataset;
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
			left: Math.min(slot?.left ?? rect.left, rect.left),
			right: Math.max(slot?.right ?? rect.right, rect.right),
		});
	}
	const sorted = [...slots.values()].sort((a, b) => a.left - b.left);
	const pinnedCount = snapshot.tabs.findIndex((tab) => !tab.pinned);
	const segment = pinnedCount === -1 ? snapshot.tabs.length : pinnedCount;
	// The boundary right after the pinned Tabs, where a Tab kept on their side of it lands.
	const segmentEdge =
		sorted.find((slot) => slot.after === segment)?.right ?? sorted[0]?.left ?? rowLeft;
	const slot = sorted.find((candidate) => candidate.right > clientX);
	if (slot === undefined) {
		const end = pinned ? segmentEdge : (sorted.at(-1)?.right ?? rowLeft);
		return { index: undefined, inlineStart: end - rowLeft };
	}
	const before = clientX < (slot.left + slot.right) / 2;
	const boundary = before ? slot.before : slot.after;
	if (pinned ? boundary > segment : boundary < segment) {
		return { index: segment, inlineStart: segmentEdge - rowLeft };
	}
	return { index: boundary, inlineStart: (before ? slot.left : slot.right) - rowLeft };
}
