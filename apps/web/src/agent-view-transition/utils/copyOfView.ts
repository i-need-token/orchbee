/**
 * Puts a copy of a view into `place` as the view shows now, scrolled as it is and with its short
 * animations at their ends. Nothing reaches the copy, and nothing that looks for the view by its data
 * attributes takes the copy for it. Null where the view cannot be copied.
 */
export function copyOfView(view: HTMLElement, place: HTMLElement): HTMLElement | null {
	const copy = view.cloneNode(true);
	if (!(copy instanceof HTMLElement)) return null;
	for (const name of copy.getAttributeNames()) {
		if (name.startsWith('data-')) copy.removeAttribute(name);
	}
	copy.inert = true;
	place.append(copy);
	const copies = copy.querySelectorAll('*');
	for (const [index, { scrollLeft, scrollTop }] of view.querySelectorAll('*').entries()) {
		if (scrollLeft !== 0 || scrollTop !== 0) copies[index]?.scrollTo(scrollLeft, scrollTop);
	}
	for (const animation of copy.getAnimations({ subtree: true })) {
		const end = animation.effect?.getComputedTiming().endTime;
		if (typeof end === 'number' && Number.isFinite(end)) animation.finish();
	}
	return copy;
}
