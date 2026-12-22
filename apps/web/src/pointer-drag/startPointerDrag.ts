import { carryPointerDrag } from './carryPointerDrag';
import type { PointerDragCargo } from './pointer-drag-cargo';
import { PointerDragCarrier } from './PointerDragCarrier';

/** The Tab Strip's threshold: a press turns into a drag once the pointer travels farther. */
const DRAG_THRESHOLD = 10;

/** The bit of `PointerEvent.buttons` for the primary button. */
const PRIMARY_BUTTON = 1;

/**
 * Follows a press of the primary button on `holder` and starts a drag once the pointer travels past
 * the Tab Strip's 10 px. `start` then names what the drag carries, or returns null to leave the press
 * a click. While the drag runs, `holder` keeps the pointer, the `grabbing` cursor shows everywhere,
 * the cargo's label follows the pointer, and the drop target under the pointer, found through
 * `elementFromPoint`, hears the drag on every frame. Every key belongs to the drag: the modifiers
 * reach the target, and Esc cancels, as the window losing focus, the browser taking the pointer, or
 * the place under the pointer leaving the window does. A release drops on a target that accepts, and the click the press would end in never arrives.
 * `end`, when given, runs once a drag that `start` began is over, after its target heard the drop or
 * the leave, so a source can take down what it showed for the drag; it hears whether a target took a
 * drop, or the drag was cancelled or released where nothing takes it, and the promise that settles once
 * the move the drop started does, at once for any other end.
 */
export function startPointerDrag(
	press: PointerEvent,
	holder: Element,
	start: () => PointerDragCargo | null,
	end?: (dropped: boolean, settled: Promise<void>) => void,
): void {
	const ownerDocument = holder.ownerDocument;
	const view = ownerDocument.defaultView;
	if (view === null || press.button !== 0 || !press.isPrimary) return;
	const { pointerId } = press;
	const originX = press.clientX;
	const originY = press.clientY;

	const onPointerMove = (event: PointerEvent) => {
		if (event.pointerId !== pointerId) return;
		// Without the primary button the press is over, though its release went unseen.
		if ((event.buttons & PRIMARY_BUTTON) === 0) {
			stop();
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
	/** A release, another press, or the browser taking the pointer before the drag starts. */
	const onPressEnd = (event: PointerEvent) => {
		if (event.pointerId === pointerId) stop();
	};
	/** A link or an image in the holder would start the browser's own drag instead. */
	const onNativeDragStart = (event: DragEvent) => {
		if (event.target instanceof view.Node && holder.contains(event.target)) event.preventDefault();
	};

	const begin = (cargo: PointerDragCargo, event: PointerEvent) => {
		unfollowPress();
		let captured = false;
		try {
			holder.setPointerCapture(pointerId);
			captured = true;
		} catch {
			// The pointer is gone, or the host keeps no capture; the window still hears its release.
		}
		const carry = () =>
			new PointerDragCarrier({ cargo, label: 'always', ownerDocument, pointer: event });
		carryPointerDrag(carry, pointerId, ownerDocument, (dropped, settled) => {
			view.removeEventListener('dragstart', onNativeDragStart, true);
			if (captured) {
				try {
					holder.releasePointerCapture(pointerId);
				} catch {
					// The capture already ended with the pointer.
				}
			}
			end?.(dropped, settled);
		});
	};
	const unfollowPress = () => {
		view.removeEventListener('pointermove', onPointerMove, true);
		view.removeEventListener('pointerup', onPressEnd, true);
		view.removeEventListener('pointercancel', onPressEnd, true);
		view.removeEventListener('pointerdown', onPressEnd, true);
	};
	const stop = () => {
		unfollowPress();
		view.removeEventListener('dragstart', onNativeDragStart, true);
	};

	view.addEventListener('pointermove', onPointerMove, true);
	view.addEventListener('pointerup', onPressEnd, true);
	view.addEventListener('pointercancel', onPressEnd, true);
	view.addEventListener('pointerdown', onPressEnd, true);
	view.addEventListener('dragstart', onNativeDragStart, true);
}
