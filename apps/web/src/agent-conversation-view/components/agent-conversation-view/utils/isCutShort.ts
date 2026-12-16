/**
 * Whether an element's text, or a part of it, is cut short by its box, which is when a tooltip may
 * show that text whole.
 */
export function isCutShort(element: Element | null): boolean {
	if (element === null) return false;
	return [element, ...element.querySelectorAll('*')].some(
		(node) => node.scrollWidth > node.clientWidth,
	);
}
