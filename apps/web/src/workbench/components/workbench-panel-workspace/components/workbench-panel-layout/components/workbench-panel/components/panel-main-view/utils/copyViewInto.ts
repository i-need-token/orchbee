/**
 * Puts a copy of a view into `place` that shows what the view shows now: scrolled as it is, its short
 * animations at their ends. Nothing that looks for the view by its data attributes finds the copy.
 */
export function copyViewInto(place: HTMLElement, view: Element): void {
	const copy = view.cloneNode(true);
	if (!(copy instanceof HTMLElement)) return;
	for (const name of copy.getAttributeNames()) {
		if (name.startsWith('data-')) copy.removeAttribute(name);
	}
	place.replaceChildren(copy);
	const copies = copy.querySelectorAll('*');
	for (const [index, { scrollLeft, scrollTop }] of view.querySelectorAll('*').entries()) {
		if (scrollLeft === 0 && scrollTop === 0) continue;
		copies[index]?.scrollTo({ behavior: 'instant', left: scrollLeft, top: scrollTop });
	}
	for (const animation of copy.getAnimations({ subtree: true })) {
		const end = animation.effect?.getComputedTiming().endTime;
		if (typeof end === 'number' && Number.isFinite(end)) animation.finish();
	}
}
