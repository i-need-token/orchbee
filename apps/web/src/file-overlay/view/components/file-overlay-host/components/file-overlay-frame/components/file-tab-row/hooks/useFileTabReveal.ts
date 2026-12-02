import { useLayoutEffect, type RefObject } from 'react';

/** A length the row's style computes, or none where it computes no length. */
function computedLength(value: string): number {
	const length = Number.parseFloat(value);
	return Number.isFinite(length) ? length : 0;
}

/**
 * Scrolls the row just enough that the active tab's slot shows whole, or from its start where the row
 * is too narrow for it, as VS Code reveals the tab. The slot stays clear of the row's scroll padding,
 * where the row fades out toward tabs hidden past an end. It reads the slot from the layout, which
 * leaves out the offset a drag along the row gives a tab.
 */
function revealActiveTab(row: HTMLElement, list: HTMLElement): void {
	const tab = list.querySelector<HTMLElement>(':scope > [role="tab"][data-active]');
	const style = row.ownerDocument.defaultView?.getComputedStyle(row);
	if (tab === null || style === undefined) return;
	const rowBox = row.getBoundingClientRect();
	const start = rowBox.left + computedLength(style.scrollPaddingInlineStart);
	const end = rowBox.right - computedLength(style.scrollPaddingInlineEnd);
	const left = list.getBoundingClientRect().left + tab.offsetLeft;
	const right = left + tab.offsetWidth;
	if (left < start || tab.offsetWidth > end - start) {
		// The first tab keeps the row's padding before it.
		row.scrollLeft = tab.offsetLeft === 0 ? 0 : row.scrollLeft + left - start;
	} else if (right > end) row.scrollLeft += right - end;
}

/**
 * Keeps the active tab in view whenever another tab becomes active, a tab opens, closes or moves,
 * the row changes width, or the tabs do, as when a label gains its folders or a font arrives. It
 * scrolls only the row: revealing through the document would also scroll the Workbench beneath
 * the overlay. `listReference` holds the tabs inside the row, as wide as they are together, and
 * `order` names the tabs in the row's order.
 */
export function useFileTabReveal(
	rowReference: RefObject<HTMLElement | null>,
	listReference: RefObject<HTMLElement | null>,
	activeId: string | null,
	order: string,
): void {
	useLayoutEffect(() => {
		const row = rowReference.current;
		const list = listReference.current;
		if (row !== null && list !== null) revealActiveTab(row, list);
	}, [activeId, listReference, order, rowReference]);
	useLayoutEffect(() => {
		const row = rowReference.current;
		const list = listReference.current;
		if (row === null || list === null) return undefined;
		const observer = new ResizeObserver(() => revealActiveTab(row, list));
		observer.observe(row);
		observer.observe(list);
		return () => observer.disconnect();
	}, [listReference, rowReference]);
}
