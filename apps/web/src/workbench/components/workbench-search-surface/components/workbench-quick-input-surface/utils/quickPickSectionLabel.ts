/** The label above a list's item while the item starts a section; null otherwise. */
export function quickPickSectionLabel(item: Element): HTMLElement | null {
	const before = item.previousElementSibling;
	return before instanceof HTMLElement && before.getAttribute('role') === 'presentation'
		? before
		: null;
}
