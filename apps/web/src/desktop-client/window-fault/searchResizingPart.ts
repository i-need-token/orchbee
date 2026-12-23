import { DesktopWindowPartSchema, type DesktopWindowPart } from '@orchbee/desktop-client-protocol';

function partOf(element: Element): DesktopWindowPart {
	for (let each: Element | null = element; each !== null; each = each.parentElement) {
		const part = DesktopWindowPartSchema.safeParse(each.getAttribute('data-slot'));
		if (part.success) return part.data;
	}
	return 'other';
}

/**
 * Looks for what a running resize loop turns on until the function it returns is called with the
 * number of frames that passed, which names the part of the window: that of the element whose size
 * changed, or which an observer was given, most often and in at least half of them. The second
 * counts because a new observer always reports once, whatever the size, so one that is made anew
 * from its own report loops over an element that never changes.
 */
export function searchResizingPart(document: Document): (frames: number) => DesktopWindowPart {
	const times = new Map<Element, number>();
	const note = (element: Element): void => {
		times.set(element, (times.get(element) ?? 0) + 1);
	};
	const sizes = new ResizeObserver((entries) => {
		for (const { target } of entries) note(target);
	});
	for (const element of document.body.querySelectorAll('*')) sizes.observe(element);
	const { prototype } = ResizeObserver;
	const { observe } = prototype;
	prototype.observe = function observeNoted(target, options) {
		note(target);
		observe.call(this, target, options);
	};
	return (frames) => {
		prototype.observe = observe;
		sizes.disconnect();
		// Beyond the one report that each element made at the start.
		let most = 1 + Math.max(1, frames / 2);
		let found: Element | null = null;
		for (const [element, count] of times) {
			if (count < most || (found !== null && count === most)) continue;
			most = count;
			found = element;
		}
		return found === null ? 'none' : partOf(found);
	};
}
