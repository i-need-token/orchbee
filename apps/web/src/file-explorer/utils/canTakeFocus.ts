/** Whether an element of the Explorer can take the keys: still in the document and not in a hidden view. */
export function canTakeFocus(element: HTMLElement | null): element is HTMLElement {
	return element !== null && element.isConnected && element.closest('[hidden]') === null;
}
