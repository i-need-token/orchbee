import { holdDragCursor } from '@orchbee/ui/components';

import type { PointerDragCarrier } from './PointerDragCarrier';

/** The bit of `PointerEvent.buttons` for the primary button. */
const PRIMARY_BUTTON = 1;

/** Keeps a click from its element and from the browser's default action. */
function swallowEvent(event: MouseEvent): void {
	event.preventDefault();
	event.stopPropagation();
}

/**
 * Carries a drag under the pointer `pointerId`, whose button is down, until a release ends it, in the
 * carrier `carry` makes once the `grabbing` cursor shows, so a refusal of the first target it finds
 * shows at once. While it runs, the `grabbing` cursor shows everywhere, the label follows the
 * pointer, and the drop target under the pointer hears the drag on every frame. Every key belongs to
 * the drag: the modifiers reach the target, and Esc cancels, as the window losing focus, the browser
 * taking the pointer, or the place under the pointer leaving the window does. A release drops on a
 * target that accepts, and the click the press would end in never arrives. `end` runs once the drag
 * is over, after its target heard the drop or the leave, and hears whether a target took a drop, and
 * the promise that settles once the move that drop started does, at once for any other end.
 */
export function carryPointerDrag(
	carry: () => PointerDragCarrier,
	pointerId: number,
	ownerDocument: Document,
	end: (dropped: boolean, settled: Promise<void>) => void,
): void {
	const view = ownerDocument.defaultView;
	const releaseCursor = holdDragCursor(ownerDocument);
	const carrier = carry();
	if (view === null) {
		releaseCursor();
		carrier.cancel();
		end(false, Promise.resolve());
		return;
	}
	let frame: number | null = null;

	const tick = () => {
		frame = view.requestAnimationFrame(tick);
		if (carrier.follow()) cancel(true);
	};
	/** Swallows the click, or double click, that the release of this press is about to cause. */
	const swallowClick = () => {
		view.addEventListener('click', swallowEvent, true);
		view.addEventListener('dblclick', swallowEvent, true);
		view.setTimeout(() => {
			view.removeEventListener('click', swallowEvent, true);
			view.removeEventListener('dblclick', swallowEvent, true);
		}, 0);
	};
	/** Swallows the click that ends a cancelled drag's press, unless the pointer presses again first. */
	const awaitRelease = () => {
		const settle = (event: PointerEvent) => {
			if (event.pointerId !== pointerId) return;
			view.removeEventListener('pointerup', settle, true);
			view.removeEventListener('pointerdown', settle, true);
			view.removeEventListener('pointercancel', settle, true);
			if (event.type === 'pointerup') swallowClick();
		};
		view.addEventListener('pointerup', settle, true);
		view.addEventListener('pointerdown', settle, true);
		view.addEventListener('pointercancel', settle, true);
	};

	const onPointerMove = (event: PointerEvent) => {
		if (event.pointerId !== pointerId) return;
		// Without the primary button the press is over, though its release went unseen.
		if ((event.buttons & PRIMARY_BUTTON) === 0) {
			cancel(false);
			return;
		}
		event.preventDefault();
		carrier.move(event);
	};
	const onPointerUp = (event: PointerEvent) => {
		if (event.pointerId !== pointerId) return;
		carrier.move(event);
		const left = carrier.follow();
		const dropped = !left && carrier.accepts;
		stop();
		swallowClick();
		let settled = Promise.resolve();
		if (left) carrier.cancel();
		else settled = carrier.drop();
		end(dropped, settled);
	};
	const onKey = (event: KeyboardEvent) => {
		event.preventDefault();
		event.stopPropagation();
		if (event.type === 'keydown' && event.key === 'Escape') cancel(true);
		else if (carrier.hold(event)) cancel(true);
	};
	/** The browser took the pointer, as for a touch that scrolls: no release follows. */
	const onPointerCancel = (event: PointerEvent) => {
		if (event.pointerId === pointerId) cancel(false);
	};
	/** Another press of the pointer means its release went unseen: the press is over. */
	const onPointerDown = (event: PointerEvent) => {
		if (event.pointerId === pointerId) cancel(false);
	};
	/** The window lost focus with the button still down. */
	const onBlur = () => {
		cancel(true);
	};
	const onSelectStart = (event: Event) => {
		event.preventDefault();
	};

	/**
	 * Ends the drag without dropping. A drag cancelled with the button still down ends its press
	 * without a click.
	 */
	const cancel = (pressed: boolean) => {
		stop();
		carrier.cancel();
		if (pressed) awaitRelease();
		end(false, Promise.resolve());
	};
	const stop = () => {
		view.removeEventListener('pointermove', onPointerMove, true);
		view.removeEventListener('pointerup', onPointerUp, true);
		view.removeEventListener('pointercancel', onPointerCancel, true);
		view.removeEventListener('pointerdown', onPointerDown, true);
		view.removeEventListener('selectstart', onSelectStart, true);
		view.removeEventListener('keydown', onKey, true);
		view.removeEventListener('keyup', onKey, true);
		view.removeEventListener('blur', onBlur);
		if (frame !== null) view.cancelAnimationFrame(frame);
		frame = null;
		releaseCursor();
	};

	view.addEventListener('pointermove', onPointerMove, true);
	view.addEventListener('pointerup', onPointerUp, true);
	view.addEventListener('pointercancel', onPointerCancel, true);
	view.addEventListener('pointerdown', onPointerDown, true);
	view.addEventListener('selectstart', onSelectStart, true);
	view.addEventListener('keydown', onKey, true);
	view.addEventListener('keyup', onKey, true);
	view.addEventListener('blur', onBlur);
	frame = view.requestAnimationFrame(tick);
}
