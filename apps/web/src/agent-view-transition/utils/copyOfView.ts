import type { SheetColor } from '../sheet/sheet-types';

/**
 * Puts a page into `place` that shows what a view shows now, on the ground it stands on: scrolled as
 * it is, its short animations at their ends, its canvases with their pictures. Nothing reaches the
 * page, and nothing that looks for the view by its data attributes takes the page for it. Null where
 * the view cannot be copied.
 */
export function copyOfView(
	view: HTMLElement,
	place: HTMLElement,
	[red, green, blue]: SheetColor,
): HTMLElement | null {
	const copy = view.cloneNode(true);
	if (!(copy instanceof HTMLElement)) return null;
	for (const name of copy.getAttributeNames()) {
		if (name.startsWith('data-')) copy.removeAttribute(name);
	}
	const page = view.ownerDocument.createElement('div');
	page.inert = true;
	page.style.backgroundColor = `rgb(${red * 255} ${green * 255} ${blue * 255})`;
	page.append(copy);
	place.append(page);
	const copies = copy.querySelectorAll('*');
	for (const [index, original] of view.querySelectorAll('*').entries()) {
		const { scrollLeft, scrollTop } = original;
		const copied = copies[index];
		if (scrollLeft !== 0 || scrollTop !== 0) copied?.scrollTo(scrollLeft, scrollTop);
		if (original instanceof HTMLCanvasElement && copied instanceof HTMLCanvasElement) {
			if (original.width > 0 && original.height > 0) {
				copied.getContext('2d')?.drawImage(original, 0, 0);
			}
		}
	}
	for (const animation of copy.getAnimations({ subtree: true })) {
		const end = animation.effect?.getComputedTiming().endTime;
		if (typeof end === 'number' && Number.isFinite(end)) animation.finish();
	}
	return page;
}
