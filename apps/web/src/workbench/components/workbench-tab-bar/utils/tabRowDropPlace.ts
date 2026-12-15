import type { TabModel } from '@orchbee/tab-strip';

type TabRowSnapshot = ReturnType<TabModel['getSnapshot']>;
type TabRowGroup = TabRowSnapshot['groups'][number];

/** Where a drop on an Area's Tab row puts the new Tab, as the Server places it. */
export type TabRowDropPlace =
	/**
	 * A new Tab at `index`, a boundary among the row's Tabs, or at the end without one, joining
	 * `group`, the group of the Tab before it, or none. The insertion shows `inlineStart` pixels from
	 * the row's start.
	 */
	| {
			readonly group: TabRowGroup | null;
			readonly index: number | undefined;
			readonly inlineStart: number;
			readonly kind: 'insert';
	  }
	/** Before a pinned Tab, where no new Tab can go. */
	| { readonly kind: 'pinned' }
	/** Where the Tab the move closes already stands, so the drop would change nothing. */
	| { readonly kind: 'unchanged' };

/** A stretch of the row that a pointer lands before or after: a Tab, or a group's name. */
interface RowSlot {
	/** The boundary a drop before the slot's middle takes. */
	readonly before: number;
	/** The boundary a drop after its middle takes. */
	readonly after: number;
	readonly left: number;
	readonly right: number;
}

/** The Tabs and group names the row shows now, in their order. */
function rowSlots(row: HTMLElement, snapshot: TabRowSnapshot): readonly RowSlot[] {
	const groups = new Map(snapshot.groups.map((group) => [group.id, group]));
	const slots: RowSlot[] = [];
	for (const element of row.querySelectorAll<HTMLElement>(
		'[role="tab"][data-tab-id], [data-tab-strip-group-header][data-group-id]',
	)) {
		const rect = element.getBoundingClientRect();
		if (rect.width <= 0) continue;
		const { groupId, tabId } = element.dataset;
		if (tabId !== undefined) {
			const index = snapshot.tabs.findIndex((tab) => tab.id === tabId);
			const tab = snapshot.tabs[index];
			// A collapsed group's Tabs stand behind its name.
			if (tab === undefined || (tab.group !== null && groups.get(tab.group)?.collapsed === true)) {
				continue;
			}
			slots.push({ after: index + 1, before: index, left: rect.left, right: rect.right });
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
			left: rect.left,
			right: rect.right,
		});
	}
	return slots.sort((a, b) => a.left - b.left);
}

/**
 * Where a drop at `clientX` on `row`, an Area's horizontal Tab row showing `snapshot`, puts a new
 * Tab. Over a Tab or a group's name the drop goes before or after it by the pointer's half; past the
 * last Tab it goes at the end, in no group. `closingTabId` names the Tab of this Area that the move
 * closes, which counts as the Server counts it: the boundaries on both its sides are where it stands.
 * The new Tab joins the group of the Tab before it that stays, never a pinned Tab's, and never goes
 * before a pinned Tab that stays.
 */
export function tabRowDropPlace(
	row: HTMLElement,
	snapshot: TabRowSnapshot,
	clientX: number,
	closingTabId: string | null,
): TabRowDropPlace {
	const slots = rowSlots(row, snapshot);
	const slot = slots.find((candidate) => candidate.right > clientX);
	const before = slot !== undefined && clientX < (slot.left + slot.right) / 2;
	let index: number | undefined;
	let edge = slots.at(-1)?.right ?? row.getBoundingClientRect().left;
	if (slot !== undefined) {
		index = before ? slot.before : slot.after;
		edge = before ? slot.left : slot.right;
	}
	const boundary = index ?? snapshot.tabs.length;
	const closing =
		closingTabId === null ? -1 : snapshot.tabs.findIndex((tab) => tab.id === closingTabId);
	if (closing !== -1 && (boundary === closing || boundary === closing + 1)) {
		return { kind: 'unchanged' };
	}
	if (
		snapshot.tabs.slice(boundary).some((tab, offset) => tab.pinned && boundary + offset !== closing)
	) {
		return { kind: 'pinned' };
	}
	const previous = snapshot.tabs[boundary - 1 === closing ? boundary - 2 : boundary - 1];
	const groupId =
		index === undefined || previous === undefined || previous.pinned ? null : previous.group;
	return {
		group:
			groupId === null ? null : (snapshot.groups.find((group) => group.id === groupId) ?? null),
		index,
		inlineStart: edge - row.getBoundingClientRect().left,
		kind: 'insert',
	};
}
