/** The outermost item that shows whole in its list, at its end or its start; -1 for none. */
function outermostShown(
	list: HTMLElement,
	items: readonly Element[],
	direction: 'next' | 'previous',
): number {
	const top = list.getBoundingClientRect().top + list.clientTop;
	const bottom = top + list.clientHeight;
	let outermost = -1;
	for (const [index, item] of items.entries()) {
		const bounds = item.getBoundingClientRect();
		// Half a pixel of leeway, as fractional layout puts an edge a little past where it shows.
		if (bounds.top < top - 0.5 || bounds.bottom > bottom + 0.5) continue;
		if (direction === 'previous') return index;
		outermost = index;
	}
	return outermost;
}

/**
 * The index of the item a page key makes active among a list's `items`, as VS Code's list pages: the
 * last or the first item that shows whole, or, when that one or one past it is active already, the
 * one that does after the list scrolled by its height. Null where the list scrolls no further.
 */
export function quickPickPageItem(
	list: HTMLElement,
	items: readonly Element[],
	activeIndex: number,
	direction: 'next' | 'previous',
): number | null {
	const shown = outermostShown(list, items, direction);
	const reached =
		activeIndex >= 0 && (direction === 'next' ? activeIndex >= shown : activeIndex <= shown);
	if (shown >= 0 && !reached) return shown;
	const before = list.scrollTop;
	list.scrollTop = before + (direction === 'next' ? list.clientHeight : -list.clientHeight);
	if (list.scrollTop === before) return null;
	const scrolled = outermostShown(list, items, direction);
	return scrolled < 0 ? null : scrolled;
}
