/** A Tab, or a group's name, where a row showed it as a drag came over the row. */
export interface TabRowItemBox {
	readonly groupId: string | undefined;
	readonly left: number;
	readonly right: number;
	readonly tabId: string | undefined;
}

/**
 * The Tabs and group names `row` shows, where they stand now. A row measured as a drag comes over
 * it, before it opens room for the drag, keeps the places the drag finds there still while its Tabs
 * move aside.
 */
export function measureTabRow(row: HTMLElement): readonly TabRowItemBox[] {
	const boxes: TabRowItemBox[] = [];
	for (const element of row.querySelectorAll<HTMLElement>(
		'[role="tab"][data-tab-id], [data-tab-strip-group-header][data-group-id]',
	)) {
		const rect = element.getBoundingClientRect();
		if (rect.width <= 0) continue;
		const { groupId, tabId } = element.dataset;
		boxes.push({ groupId, left: rect.left, right: rect.right, tabId });
	}
	return boxes;
}
