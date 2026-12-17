import { useMemoizedFn } from '@orchbee/foundation/react';
import { holdDragCursor } from '@orchbee/ui/components';
import {
	useEffect,
	useLayoutEffect,
	useRef,
	type PointerEvent as ReactPointerEvent,
	type RefObject,
} from 'react';

import type { FloatingFrameBox, FloatingFrameRegions } from '../../../../model';

/** The Tab Strip's threshold: a press turns into a move once the pointer travels farther. */
const DRAG_THRESHOLD = 10;

/** The bit of `PointerEvent.buttons` for the primary button. */
const PRIMARY_BUTTON = 1;

/** What a press on picture-in-picture does as the pointer travels: move it, or resize it. */
interface FloatingFramePipGesture {
	/** Where picture-in-picture goes for the pointer's travel from where it showed as the press began. */
	readonly boxAt: (
		regions: FloatingFrameRegions,
		origin: FloatingFrameBox,
		deltaX: number,
		deltaY: number,
	) => FloatingFrameBox;
	/** Keeps where the release left picture-in-picture. */
	readonly keep: (regions: FloatingFrameRegions, landed: FloatingFrameBox) => void;
	readonly kind: 'move' | 'resize';
	/** Hears that the press is over, however it ended. */
	readonly onEnd?: (() => void) | undefined;
}

interface FloatingFramePipGestureOptions {
	/** Where picture-in-picture shows, which a gesture starts from. */
	readonly box: FloatingFrameBox;
	/** The frame, which a gesture moves and a resize sizes until the release keeps the result. */
	readonly frameReference: RefObject<HTMLElement | null>;
	/** What the frame lies over, which bounds a gesture. */
	readonly regions: FloatingFrameRegions;
}

interface FloatingFramePipGestures {
	/** Follows a press as `gesture` says; false when the press starts nothing. */
	readonly follow: (
		press: ReactPointerEvent<HTMLElement>,
		gesture: FloatingFramePipGesture,
	) => boolean;
	/** Whether the click that just arrived ends a move, which moved picture-in-picture instead. */
	readonly moved: () => boolean;
}

/**
 * Follows a press of the primary button on picture-in-picture, which leaves the keys where they
 * are. A move starts once the pointer travels past the Tab Strip's 10 px: picture-in-picture follows
 * the pointer under the grabbing cursor, and the click the press ends in restores nothing. A resize
 * starts with the pointer's first travel. Either keeps picture-in-picture inside the terminal area,
 * by whole pixels, and the release keeps where and how large it landed. The frame says it is moved
 * with `data-dragging` and follows by its own translation, which needs no layout, and says it is
 * resized with `data-resizing` and follows by its own size. Every key belongs to the gesture, and
 * Esc puts picture-in-picture back, as the window losing focus or the browser taking the pointer
 * does.
 */
export function useFloatingFramePipGesture({
	box,
	frameReference,
	regions,
}: FloatingFramePipGestureOptions): FloatingFramePipGestures {
	// A gesture reads the layout as it is when the pointer moves, as a window resize may change it.
	const latest = useRef({ box, regions });
	useLayoutEffect(() => {
		latest.current = { box, regions };
	});
	const stopGesture = useRef<(() => void) | null>(null);
	useEffect(() => () => stopGesture.current?.(), []);
	const movedReference = useRef(false);

	const follow = useMemoizedFn(
		(press: ReactPointerEvent<HTMLElement>, gesture: FloatingFramePipGesture): boolean => {
			if (press.button !== 0 || !press.isPrimary || stopGesture.current !== null) return false;
			const holder = press.currentTarget;
			const frame = frameReference.current;
			const view = holder.ownerDocument.defaultView;
			if (frame === null || view === null) return false;
			// The press leaves the keys and the selection where they are; only a click restores.
			press.preventDefault();
			const resizing = gesture.kind === 'resize';
			const { pointerId } = press;
			const originX = press.clientX;
			const originY = press.clientY;
			const origin = latest.current.box;
			let started = false;
			let releaseCursor: (() => void) | null = null;
			movedReference.current = false;
			const boxAt = (event: PointerEvent): FloatingFrameBox =>
				gesture.boxAt(
					latest.current.regions,
					origin,
					Math.round(event.clientX - originX),
					Math.round(event.clientY - originY),
				);

			const stop = (): void => {
				view.removeEventListener('pointermove', onPointerMove, true);
				view.removeEventListener('pointerup', onPointerUp, true);
				view.removeEventListener('pointercancel', onPointerEnd, true);
				view.removeEventListener('pointerdown', onPointerEnd, true);
				view.removeEventListener('keydown', onKey, true);
				view.removeEventListener('keypress', onKey, true);
				view.removeEventListener('keyup', onKey, true);
				view.removeEventListener('blur', stop);
				holder.removeEventListener('lostpointercapture', stop);
				if (holder.hasPointerCapture(pointerId)) holder.releasePointerCapture(pointerId);
				releaseCursor?.();
				for (const property of ['translate', 'width', 'height']) {
					frame.style.removeProperty(property);
				}
				frame.removeAttribute('data-dragging');
				frame.removeAttribute('data-resizing');
				stopGesture.current = null;
				gesture.onEnd?.();
				// The click a move ends in arrives with its release; a later one restores again.
				if (movedReference.current) {
					view.setTimeout(() => {
						movedReference.current = false;
					});
				}
			};
			const onPointerMove = (event: PointerEvent): void => {
				if (event.pointerId !== pointerId) return;
				// Without the primary button the press is over, though its release went unseen.
				if ((event.buttons & PRIMARY_BUTTON) === 0) {
					stop();
					return;
				}
				if (!started) {
					const threshold = resizing ? 0 : DRAG_THRESHOLD;
					if (Math.hypot(event.clientX - originX, event.clientY - originY) <= threshold) return;
					started = true;
					if (resizing) frame.setAttribute('data-resizing', '');
					else {
						movedReference.current = true;
						releaseCursor = holdDragCursor(holder.ownerDocument);
						frame.setAttribute('data-dragging', '');
					}
					try {
						holder.setPointerCapture(pointerId);
					} catch {
						// A pointer the browser no longer tracks cannot be held; the window's listeners follow it.
					}
				}
				event.preventDefault();
				const next = boxAt(event);
				// From where the layer places it now, which a window resize during the gesture may change.
				const shown = latest.current.box;
				const x = Math.round(next.left - shown.left);
				const y = Math.round(next.top - shown.top);
				frame.style.setProperty('translate', `${x}px ${y}px`);
				if (resizing) {
					frame.style.setProperty('width', `${next.width}px`);
					frame.style.setProperty('height', `${next.height}px`);
				}
			};
			const onPointerUp = (event: PointerEvent): void => {
				if (event.pointerId !== pointerId) return;
				const landed = started ? boxAt(event) : null;
				stop();
				if (landed !== null) gesture.keep(latest.current.regions, landed);
			};
			/** The browser took the pointer, or the pointer pressed again after an unseen release. */
			const onPointerEnd = (event: PointerEvent): void => {
				if (event.pointerId === pointerId) stop();
			};
			const onKey = (event: KeyboardEvent): void => {
				if (!started) return;
				event.preventDefault();
				event.stopPropagation();
				if (event.type === 'keydown' && event.key === 'Escape') stop();
			};

			view.addEventListener('pointermove', onPointerMove, true);
			view.addEventListener('pointerup', onPointerUp, true);
			view.addEventListener('pointercancel', onPointerEnd, true);
			view.addEventListener('pointerdown', onPointerEnd, true);
			view.addEventListener('keydown', onKey, true);
			view.addEventListener('keypress', onKey, true);
			view.addEventListener('keyup', onKey, true);
			view.addEventListener('blur', stop);
			holder.addEventListener('lostpointercapture', stop);
			stopGesture.current = stop;
			return true;
		},
	);
	return { follow, moved: () => movedReference.current };
}
