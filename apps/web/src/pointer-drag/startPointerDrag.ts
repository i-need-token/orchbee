import { holdDragCursor } from '@orchbee/ui/components';

import type { PointerDragCargo } from './pointer-drag-cargo';
import { PointerDragCarrier } from './PointerDragCarrier';

/** The Tab Strip's threshold: a press turns into a drag once the pointer travels farther. */
const DRAG_THRESHOLD = 10;

/** The bit of `PointerEvent.buttons` for the primary button. */
const PRIMARY_BUTTON = 1;

/** Keeps a click from its element and from the browser's default action. */
function swallowEvent(event: MouseEvent): void {
	event.preventDefault();
	event.stopPropagation();
}

/**
 * Follows a press of the primary button on `holder` and starts a drag once the pointer travels past
 * the Tab Strip's 10 px. `start` then names what the drag carries, or returns null to leave the press
 * a click. While the drag runs, `holder` keeps the pointer, the `grabbing` cursor shows everywhere,
 * the cargo's label follows the pointer, and the drop target under the pointer, found through
 * `elementFromPoint`, hears the drag on every frame. Every key belongs to the drag: the modifiers
 * reach the target, and Esc cancels, as the window losing focus or the browser taking the pointer
 * does. A release drops on a target that accepts, and the click the press would end in never arrives.
 * `end`, when given, runs once a drag that `start` began is over, after its target heard the drop or
 * the leave, so a source can take down what it showed for the drag; it hears whether a target took a
 * drop, or the drag was cancelled or released where nothing takes it.
 */
export function startPointerDrag(
	press: PointerEvent,
	holder: Element,
	start: () => PointerDragCargo | null,
	end?: (dropped: boolean) => void,
): void {
	const ownerDocument = holder.ownerDocument;
	const view = ownerDocument.defaultView;
	if (view === null || press.button !== 0 || !press.isPrimary) return;
	const { pointerId } = press;
	const originX = press.clientX;
	const originY = press.clientY;
	let carrier: PointerDragCarrier | null = null;
	let captured = false;
	let releaseCursor: (() => void) | null = null;
	let frame: number | null = null;

	const tick = () => {
		frame = view.requestAnimationFrame(tick);
		carrier?.follow();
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
		if (carrier !== null) {
			event.preventDefault();
			carrier.move(event);
			return;
		}
		if (Math.hypot(event.clientX - originX, event.clientY - originY) <= DRAG_THRESHOLD) return;
		const cargo = start();
		if (cargo === null) {
			stop();
			return;
		}
		begin(cargo, event);
	};
	const onPointerUp = (event: PointerEvent) => {
		if (event.pointerId !== pointerId) return;
		const active = carrier;
		if (active === null) {
			stop();
			return;
		}
		active.move(event);
		active.follow();
		const dropped = active.accepts;
		stop();
		swallowClick();
		active.drop();
		end?.(dropped);
	};
	const onKey = (event: KeyboardEvent) => {
		if (carrier === null) return;
		event.preventDefault();
		event.stopPropagation();
		if (event.type === 'keydown' && event.key === 'Escape') cancel(true);
		else carrier.hold(event);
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
	/** A link or an image in the holder would start the browser's own drag instead. */
	const onNativeDragStart = (event: DragEvent) => {
		if (event.target instanceof view.Node && holder.contains(event.target)) event.preventDefault();
	};
	const onSelectStart = (event: Event) => {
		if (carrier !== null) event.preventDefault();
	};

	const begin = (cargo: PointerDragCargo, event: PointerEvent) => {
		try {
			holder.setPointerCapture(pointerId);
			captured = true;
		} catch {
			// The pointer is gone, or the host keeps no capture; the window still hears its release.
		}
		releaseCursor = holdDragCursor(ownerDocument);
		view.addEventListener('keydown', onKey, true);
		view.addEventListener('keyup', onKey, true);
		view.addEventListener('blur', onBlur);
		carrier = new PointerDragCarrier({ cargo, label: 'always', ownerDocument, pointer: event });
		frame = view.requestAnimationFrame(tick);
	};
	/**
	 * Ends the press without dropping. A drag cancelled with the button still down ends its press
	 * without a click.
	 */
	const cancel = (pressed: boolean) => {
		const active = carrier;
		stop();
		if (active === null) return;
		active.cancel();
		if (pressed) awaitRelease();
		end?.(false);
	};
	const stop = () => {
		view.removeEventListener('pointermove', onPointerMove, true);
		view.removeEventListener('pointerup', onPointerUp, true);
		view.removeEventListener('pointercancel', onPointerCancel, true);
		view.removeEventListener('pointerdown', onPointerDown, true);
		view.removeEventListener('dragstart', onNativeDragStart, true);
		view.removeEventListener('selectstart', onSelectStart, true);
		view.removeEventListener('keydown', onKey, true);
		view.removeEventListener('keyup', onKey, true);
		view.removeEventListener('blur', onBlur);
		if (frame !== null) view.cancelAnimationFrame(frame);
		frame = null;
		if (captured) {
			captured = false;
			try {
				holder.releasePointerCapture(pointerId);
			} catch {
				// The capture already ended with the pointer.
			}
		}
		releaseCursor?.();
		releaseCursor = null;
		carrier = null;
	};

	view.addEventListener('pointermove', onPointerMove, true);
	view.addEventListener('pointerup', onPointerUp, true);
	view.addEventListener('pointercancel', onPointerCancel, true);
	view.addEventListener('pointerdown', onPointerDown, true);
	view.addEventListener('dragstart', onNativeDragStart, true);
	view.addEventListener('selectstart', onSelectStart, true);
}
