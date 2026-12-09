/**
 * Whether an element, or text inside it, is cut short by its box, which is when a tooltip may show
 * that text whole.
 */
export function isTextCutShort(element: Element | null | undefined): boolean {
	if (element === null || element === undefined) return false;
	return [element, ...element.querySelectorAll('*')].some(
		(node) => node.scrollWidth > node.clientWidth,
	);
}
