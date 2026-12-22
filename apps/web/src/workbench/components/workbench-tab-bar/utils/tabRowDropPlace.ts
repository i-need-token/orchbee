import type { TabModel } from '@orchbee/tab-strip';

import type { TabRowItemBox } from './measureTabRow';

type TabRowSnapshot = ReturnType<TabModel['getSnapshot']>;

/** Where a drop on an Area's Tab row puts the new Tab, as the Server places it. */
export interface TabRowDropPlace {
	/** The boundary among the row's Tabs it lands at; absent, at the end. */
	readonly index: number | undefined;
}

/** A stretch of the row that a pointer lands before or after: a Tab, or a group's name. */
interface RowSlot {
	/** The boundary a drop before the slot's middle takes. */
	readonly before: number;
	/** The boundary a drop after its middle takes. */
	readonly after: number;
	readonly left: number;
	readonly right: number;
}

/** The Tabs and group names of `boxes`, in their order. */
function rowSlots(boxes: readonly TabRowItemBox[], snapshot: TabRowSnapshot): readonly RowSlot[] {
	const groups = new Map(snapshot.groups.map((group) => [group.id, group]));
	const slots: RowSlot[] = [];
	for (const { groupId, left, right, tabId } of boxes) {
		if (tabId !== undefined) {
			const index = snapshot.tabs.findIndex((tab) => tab.id === tabId);
			const tab = snapshot.tabs[index];
			// A collapsed group's Tabs stand behind its name.
			if (tab === undefined || (tab.group !== null && groups.get(tab.group)?.collapsed === true)) {
				continue;
			}
			slots.push({ after: index + 1, before: index, left, right });
			continue;
		}
		const group = groupId === undefined ? undefined : groups.get(groupId);
		const first = snapshot.tabs.findIndex((tab) => tab.group === groupId);
		let last = first;
		while (snapshot.tabs[last + 1]?.group === groupId) last += 1;
		if (group === undefined || first === -1) continue;
		// A drop after a collapsed group's name joins the group; an open group's name leads its Tabs.
		slots.push({
			after: group.collapsed ? last + 1 : first,
			before: first,
			left,
			right,
		});
	}
	return slots.sort((a, b) => a.left - b.left);
}

/**
 * Where a drop at `clientX` among `boxes`, an Area's horizontal Tab row measured as it shows
 * `snapshot`, puts a new Tab. Over a Tab or a group's name the drop goes before or after it by the
 * pointer's half, and among the pinned Tabs right after the last of them; past the last Tab it goes at
 * the end. `closingTabId` names the Tab of this Area that the move closes, which counts as the Server
 * counts it: the boundaries on both its sides are where it stands, so a drop there changes nothing and
 * the place is null.
 */
export function tabRowDropPlace(
	boxes: readonly TabRowItemBox[],
	snapshot: TabRowSnapshot,
	clientX: number,
	closingTabId: string | null,
): TabRowDropPlace | null {
	const slot = rowSlots(boxes, snapshot).find((candidate) => candidate.right > clientX);
	const closing =
		closingTabId === null ? -1 : snapshot.tabs.findIndex((tab) => tab.id === closingTabId);
	// The pinned Tabs that stay lead the row, so the new one goes after them.
	const pinnedEnd = snapshot.tabs.reduce(
		(end, tab, at) => (tab.pinned && at !== closing ? at + 1 : end),
		0,
	);
	let index: number | undefined;
	if (slot !== undefined) {
		const boundary = clientX < (slot.left + slot.right) / 2 ? slot.before : slot.after;
		index = Math.max(boundary, pinnedEnd);
	}
	const landed = index ?? snapshot.tabs.length;
	return closing !== -1 && (landed === closing || landed === closing + 1) ? null : { index };
}
