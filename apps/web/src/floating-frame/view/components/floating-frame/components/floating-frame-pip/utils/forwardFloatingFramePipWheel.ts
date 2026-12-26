import { wheelEnvironment, wheelScrollDelta } from '../../../../../../../list-scrolling';

const SCROLLING_OVERFLOW = new Set(['auto', 'scroll']);

/** The legacy notch deltas Chromium reports beside the standard ones, which editors read first. */
function legacyDeltas(wheel: WheelEvent): { wheelDeltaX?: number; wheelDeltaY?: number } {
	return {
		...('wheelDeltaX' in wheel && typeof wheel.wheelDeltaX === 'number'
			? { wheelDeltaX: wheel.wheelDeltaX }
			: {}),
		...('wheelDeltaY' in wheel && typeof wheel.wheelDeltaY === 'number'
			? { wheelDeltaY: wheel.wheelDeltaY }
			: {}),
	};
}

/**
 * The content's element at a point. Beneath the shield the content is inert, itself or in the parts
 * that hold what it shows, which keeps it from hit testing.
 */
function contentAt(content: HTMLElement, clientX: number, clientY: number): Element | undefined {
	const inert = [content, ...content.querySelectorAll<HTMLElement>('[inert]')].filter(
		(each) => each.inert,
	);
	for (const each of inert) each.inert = false;
	try {
		return content.ownerDocument
			.elementsFromPoint(clientX, clientY)
			.find((element) => element !== content && content.contains(element));
	} finally {
		for (const each of inert) each.inert = true;
	}
}

/**
 * Hands a wheel turned over picture-in-picture's click shield to the content beneath, as though the
 * shield were not there: the element under the pointer hears the same wheel, so an editor scrolls
 * as it does under the pointer. Over the title, the content's nearest point hears it. When nothing
 * there takes the wheel, the nearest element that scrolls moves as a list does.
 */
export function forwardFloatingFramePipWheel(content: HTMLElement, wheel: WheelEvent): void {
	const view = content.ownerDocument.defaultView;
	const box = content.getBoundingClientRect();
	const clientX = Math.min(Math.max(wheel.clientX, box.left), box.right - 1);
	const clientY = Math.min(Math.max(wheel.clientY, box.top), box.bottom - 1);
	const target = contentAt(content, clientX, clientY);
	if (view === null || target === undefined) return;
	const init = {
		...legacyDeltas(wheel),
		altKey: wheel.altKey,
		bubbles: true,
		cancelable: true,
		clientX,
		clientY,
		ctrlKey: wheel.ctrlKey,
		deltaMode: wheel.deltaMode,
		deltaX: wheel.deltaX,
		deltaY: wheel.deltaY,
		deltaZ: wheel.deltaZ,
		metaKey: wheel.metaKey,
		screenX: wheel.screenX,
		screenY: wheel.screenY,
		shiftKey: wheel.shiftKey,
		view,
	};
	if (!target.dispatchEvent(new WheelEvent('wheel', init))) return;
	const delta = wheelScrollDelta(
		wheel,
		wheelEnvironment(view.navigator.userAgent),
		view.devicePixelRatio,
	);
	if (delta === 0) return;
	for (
		let element: Element | null = target;
		element !== null && content.contains(element);
		element = element.parentElement
	) {
		if (
			element.scrollHeight > element.clientHeight &&
			SCROLLING_OVERFLOW.has(view.getComputedStyle(element).overflowY)
		) {
			element.scrollTop += delta;
			return;
		}
	}
}
