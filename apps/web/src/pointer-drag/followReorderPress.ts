import { holdDragCursor } from '@orchbee/ui/components';

import type { PointerDragCargo } from './pointer-drag-cargo';
import { PointerDragCarrier } from './PointerDragCarrier';
import { squeezeReorder, type ReorderSlot, type ReorderSqueeze } from './squeezeReorder';

/** The Tab Strip's threshold: a press turns into a drag once the pointer travels farther. */
const DRAG_THRESHOLD = 10;

/** The bit of `PointerEvent.buttons` for the primary button. */
const PRIMARY_BUTTON = 1;

/** One press on an item, from the press until the list shows where its drag put the held items. */
export interface ReorderGesture {
	/** Ends the gesture at once and puts every item in its slot, as when the list goes. */
	readonly dispose: () => void;
	/** The list shows other items or another order: a drag lets go of them, and a released one lands. */
	readonly listChanged: () => void;
	/** Whether the drag is over and its items only land, so that a new press may end it at once. */
	readonly settling: () => boolean;
}

/** What a drag starts with. */
interface ReorderStart {
	/** What the held items carry to the places outside the list that take it; null for nothing. */
	readonly cargo: PointerDragCargo | null;
	/** The items' elements, in their order. */
	readonly elements: readonly HTMLElement[];
	/** The places of the held items, the pressed one's among them. */
	readonly held: readonly number[];
	/** The place of the pressed item. */
	readonly pressed: number;
}

interface ReorderPressOptions {
	/** The direction in which the items follow one another. */
	readonly axis: 'block' | 'inline';
	/** The element that holds the items, which moves as they scroll. */
	readonly list: HTMLElement;
	/** The items' elements, in the order the drag started with, once the list shows its move. */
	readonly movedElements: () => readonly HTMLElement[];
	/**
	 * Called as the pointer lets go of the items it dragged, before any move, or the drag is cancelled;
	 * never as what the items carry drops elsewhere.
	 */
	readonly onDragEnd?: (() => void) | undefined;
	/** Called once the gesture is over and every item stands in its slot. */
	readonly onEnd: () => void;
	/**
	 * Asks to move the items at the places `held` to stand before the one at `before`, or last for null,
	 * which the release of a drag does.
	 */
	readonly onRelease: (held: readonly number[], before: number | null) => void;
	readonly press: PointerEvent;
	/** The runtime custom properties of an item's element. */
	readonly properties: {
		/** How far a held item still is from the pressed one it slides beside. */
		readonly gather: string;
		/** How far an item stands from its slot. */
		readonly offset: string;
	};
	/** Scrolls the list while the pointer, at `coordinate` along it, holds one of its ends. */
	readonly scroll: (coordinate: number) => void;
	/** What a drag starts with, asked as it does; null leaves the press a click. */
	readonly start: () => ReorderStart | null;
}

/** Keeps an event from its target and from the browser's default action. */
function swallowEvent(event: Event): void {
	event.preventDefault();
	event.stopPropagation();
}

/**
 * Follows a press of the primary button on one of a list's items, and reorders the list once the
 * pointer travels past the Tab Strip's threshold, with the squeeze motion of the direct reorder
 * vocabulary. The held item follows the pointer within the list, those held with it side by side with
 * it, and the others slide out of their way; the list scrolls while the pointer holds one of its ends,
 * and the `grabbing` cursor shows everywhere. Every key belongs to the drag, and Escape puts the items
 * back, as the window losing focus, the browser taking the pointer, or the place under the pointer
 * leaving the window does. A release asks for the move, and the held items land in their new places
 * once the list shows it. While the pointer is over a drop target that takes what they carry, the
 * items stand in their slots, and a release drops it there.
 */
export function followReorderPress({
	axis,
	list,
	movedElements,
	onDragEnd,
	onEnd,
	onRelease,
	press,
	properties,
	scroll,
	start,
}: ReorderPressOptions): ReorderGesture | null {
	const ownerDocument = list.ownerDocument;
	const ownerView = ownerDocument.defaultView;
	if (ownerView === null) return null;
	// Typed apart from the check, so that the handlers declared below see it as present.
	const view: Window = ownerView;
	const { pointerId } = press;
	const along = (event: PointerEvent): number => (axis === 'block' ? event.clientY : event.clientX);
	const startOf = (element: HTMLElement): number => {
		const bounds = element.getBoundingClientRect();
		return axis === 'block' ? bounds.top : bounds.left;
	};
	const originX = press.clientX;
	const originY = press.clientY;
	let phase: 'armed' | 'dragging' | 'ended' | 'landing' | 'released' = 'armed';
	let coordinate = along(press);
	// Where the press holds the item, which stays under the pointer while the drag lasts.
	let grab = 0;
	let items: readonly HTMLElement[] = [];
	let slots: readonly ReorderSlot[] = [];
	// The places of the held items and of the pressed one among them.
	let held: readonly number[] = [];
	let pressedPlace = -1;
	let gap = 0;
	// What the list shows, and where it stood in the window as it did.
	let shown: ReorderSqueeze = { index: 0, offsets: [] };
	let shownListStart = 0;
	let frame: number | null = null;
	let carrier: PointerDragCarrier | null = null;
	// Whether a release now would drop what the held items carry.
	let carried = false;
	let captured = false;
	let releaseCursor: (() => void) | null = null;

	const setOffset = (item: HTMLElement, offset: number): void => {
		item.style.setProperty(properties.offset, `${offset}px`);
	};
	/** Takes an item out of the drag, into its slot at once. */
	const rest = (item: HTMLElement): void => {
		item.removeAttribute('data-reorder');
		item.style.removeProperty(properties.offset);
		item.style.removeProperty(properties.gather);
	};
	const cancelFrame = (): void => {
		if (frame !== null) view.cancelAnimationFrame(frame);
		frame = null;
	};
	/** Marks what the held items do now; those held with the pressed one may slide beside it. */
	const markHeld = (mark: 'held' | 'landing'): void => {
		for (const place of held) {
			const beside = place !== pressedPlace && mark === 'held';
			items[place]?.setAttribute('data-reorder', beside ? 'gathered' : mark);
		}
	};
	/** Moves every item to where the pointer puts the held ones. */
	const show = (): void => {
		shownListStart = startOf(list);
		const accepted = carrier?.accepts === true;
		// The held items slide into their slots, and go to the pointer as the drag returns to the list.
		if (accepted !== carried) markHeld(accepted ? 'landing' : 'held');
		carried = accepted;
		shown = squeezeReorder(slots, held, pressedPlace, coordinate - grab - shownListStart, gap);
		for (const [place, item] of items.entries()) {
			setOffset(item, carried ? 0 : (shown.offsets[place] ?? 0));
		}
	};
	/** Slides the items held with the pressed one beside it, from where they stood as the drag started. */
	const gather = (): void => {
		const beside = held.filter((place) => place !== pressedPlace);
		for (const place of beside) {
			const item = items[place];
			item?.setAttribute('data-reorder', 'held');
			item?.style.setProperty(properties.gather, `${-(shown.offsets[place] ?? 0)}px`);
		}
		// Their motion starts from the styles they have had.
		void list.offsetWidth;
		for (const place of beside) {
			items[place]?.setAttribute('data-reorder', 'gathered');
			items[place]?.style.removeProperty(properties.gather);
		}
	};
	/** Scrolls the list while the pointer holds one of its ends, and hears the target under it. */
	const tick = (): void => {
		frame = view.requestAnimationFrame(tick);
		if (carrier?.follow() === true) {
			cancel();
			return;
		}
		const accepted = carrier?.accepts === true;
		if (!accepted) scroll(coordinate);
		// The list scrolled, by this or by the wheel: the pressed item stays under the pointer.
		const scrolled = startOf(list) !== shownListStart;
		if (scrolled || accepted !== carried) show();
	};
	/** Lets go of the pointer, the keys and the cursor. */
	const stopFollowing = (): void => {
		view.removeEventListener('pointermove', onPointerMove, true);
		view.removeEventListener('pointerup', onPointerUp, true);
		view.removeEventListener('pointercancel', onPointerCancel, true);
		view.removeEventListener('pointerdown', onPointerDown, true);
		view.removeEventListener('keydown', onKey, true);
		view.removeEventListener('keypress', onKey, true);
		view.removeEventListener('keyup', onKey, true);
		view.removeEventListener('blur', cancel);
		list.removeEventListener('lostpointercapture', cancel);
		cancelFrame();
		if (captured && list.hasPointerCapture(pointerId)) list.releasePointerCapture(pointerId);
		captured = false;
		releaseCursor?.();
		releaseCursor = null;
	};
	/** Ends the gesture with every item in its slot. */
	const finish = (): void => {
		if (phase === 'ended') return;
		phase = 'ended';
		cancelFrame();
		for (const item of items) rest(item);
		onEnd();
	};
	/** Slides the held items from where they show into their slots, then ends the gesture. */
	const land = (): void => {
		phase = 'landing';
		markHeld('landing');
		const motion: Promise<unknown>[] = [];
		for (const place of held) {
			const item = items[place];
			if (item === undefined) continue;
			setOffset(item, 0);
			for (const animation of item.getAnimations()) motion.push(animation.finished);
		}
		void Promise.allSettled(motion).then(() => {
			if (phase === 'landing') finish();
		});
	};
	/** Swallows the click, or double click, that the release of the pointer is about to cause. */
	const swallowClick = (): void => {
		view.addEventListener('click', swallowEvent, true);
		view.addEventListener('dblclick', swallowEvent, true);
		view.setTimeout(() => {
			view.removeEventListener('click', swallowEvent, true);
			view.removeEventListener('dblclick', swallowEvent, true);
		}, 0);
	};
	/** Swallows the click of a cancelled drag's release, unless the pointer presses again first. */
	const swallowReleaseClick = (): void => {
		const settle = (event: PointerEvent): void => {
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
	/** Leaves the drop target under the pointer, if any. */
	const letGo = (): void => {
		carrier?.cancel();
		carrier = null;
	};
	/** Ends the drag without a move, its items going back to their slots. */
	const putBack = (): void => {
		stopFollowing();
		letGo();
		onDragEnd?.();
		for (const item of items) setOffset(item, 0);
		land();
	};
	/** Ends the press without a move: a drag puts its items back, and a press stays a click. */
	function cancel(): void {
		if (phase === 'armed') {
			stopFollowing();
			finish();
			return;
		}
		if (phase !== 'dragging') return;
		putBack();
		swallowReleaseClick();
	}
	/** Starts the drag, unless the list has nothing to reorder and the items nothing to carry. */
	const latch = (event: PointerEvent): boolean => {
		const started = start();
		if (started === null) return false;
		const { cargo } = started;
		({ elements: items, held, pressed: pressedPlace } = started);
		const pressed = items[pressedPlace];
		if (pressed === undefined || !held.includes(pressedPlace)) return false;
		if (held.length === items.length && cargo === null) return false;
		// Measured now, as the list may have scrolled to show the item once the press made it active.
		grab = along(press) - startOf(pressed);
		const listStart = startOf(list);
		slots = items.map((item) => {
			const bounds = item.getBoundingClientRect();
			return axis === 'block'
				? { size: bounds.height, start: bounds.top - listStart }
				: { size: bounds.width, start: bounds.left - listStart };
		});
		const { columnGap, rowGap } = view.getComputedStyle(list);
		const between = Number.parseFloat(axis === 'block' ? rowGap : columnGap);
		gap = Number.isFinite(between) ? between : 0;
		for (const item of items) {
			item.setAttribute('data-reorder', 'shifted');
			setOffset(item, 0);
		}
		markHeld('held');
		try {
			list.setPointerCapture(pointerId);
			captured = true;
		} catch {
			// The pointer is no longer active; the window still hears its release.
		}
		releaseCursor = holdDragCursor(ownerDocument);
		view.addEventListener('keydown', onKey, true);
		view.addEventListener('keypress', onKey, true);
		view.addEventListener('keyup', onKey, true);
		view.addEventListener('blur', cancel);
		list.addEventListener('lostpointercapture', cancel);
		if (cargo !== null) {
			carrier = new PointerDragCarrier({
				cargo,
				label: 'over-targets',
				ownerDocument,
				pointer: event,
			});
		}
		frame = view.requestAnimationFrame(tick);
		phase = 'dragging';
		return true;
	};

	function onPointerMove(event: PointerEvent): void {
		if (event.pointerId !== pointerId) return;
		// Without the primary button the press is over, though its release went unseen.
		if ((event.buttons & PRIMARY_BUTTON) === 0) {
			cancel();
			return;
		}
		coordinate = along(event);
		const starts = phase === 'armed';
		if (starts) {
			if (Math.hypot(event.clientX - originX, event.clientY - originY) <= DRAG_THRESHOLD) return;
			if (!latch(event)) {
				cancel();
				return;
			}
		}
		event.preventDefault();
		carrier?.move(event);
		if (carrier?.follow() === true) {
			cancel();
			return;
		}
		show();
		if (starts && !carried) gather();
	}
	function onPointerUp(event: PointerEvent): void {
		if (event.pointerId !== pointerId) return;
		if (phase !== 'dragging') {
			cancel();
			return;
		}
		coordinate = along(event);
		carrier?.move(event);
		// The place under the pointer left the window as it let go: nothing moves.
		if (carrier?.follow() === true) {
			putBack();
			swallowClick();
			return;
		}
		show();
		stopFollowing();
		swallowClick();
		if (carried) {
			carrier?.drop();
			carrier = null;
			land();
			return;
		}
		letGo();
		onDragEnd?.();
		const others = [...items.keys()].filter((place) => !held.includes(place));
		const { index } = shown;
		if (held.every((place, position) => place === index + position)) {
			land();
			return;
		}
		phase = 'released';
		// The list shows the move before its next frame; when it does not, the move was refused.
		frame = view.requestAnimationFrame(() => {
			frame = null;
			if (phase !== 'released') return;
			for (const item of items) setOffset(item, 0);
			land();
		});
		onRelease(held, others[index] ?? null);
	}
	/** The browser took the pointer, as for a touch that scrolls: no release follows. */
	function onPointerCancel(event: PointerEvent): void {
		if (event.pointerId === pointerId) cancel();
	}
	/** The pointer pressed again, so its release went unseen: this press is over. */
	function onPointerDown(event: PointerEvent): void {
		if (event.pointerId === pointerId) cancel();
	}
	// While the drag holds the pointer, every key is its own, as the Sidebar's drag takes them.
	function onKey(event: KeyboardEvent): void {
		swallowEvent(event);
		const plain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
		if (event.type === 'keydown' && event.key === 'Escape' && plain) cancel();
		else if (carrier?.hold(event) === true) cancel();
	}

	view.addEventListener('pointermove', onPointerMove, true);
	view.addEventListener('pointerup', onPointerUp, true);
	view.addEventListener('pointercancel', onPointerCancel, true);
	view.addEventListener('pointerdown', onPointerDown, true);

	return {
		dispose: () => {
			stopFollowing();
			letGo();
			finish();
		},
		listChanged: () => {
			// A press that has not become a drag reads the list only once it does.
			if (phase === 'dragging') {
				// The items it measured changed: they go back at once, and the press ends quietly.
				stopFollowing();
				letGo();
				finish();
				swallowReleaseClick();
				return;
			}
			if (phase !== 'released') return;
			// The list shows the move: the other items already stand in their new slots, and the held items
			// land from where they were let go, so nothing replays the squeeze against the new order.
			cancelFrame();
			for (const item of items) rest(item);
			items = movedElements();
			markHeld('held');
			const starts = held.map((place) => {
				const item = items[place];
				return item === undefined ? 0 : startOf(item);
			});
			for (const [position, place] of held.entries()) {
				const item = items[place];
				const slot = slots[place];
				if (item === undefined || slot === undefined) continue;
				const letGoAt = shownListStart + slot.start + (shown.offsets[place] ?? 0);
				setOffset(item, letGoAt - (starts[position] ?? 0));
			}
			// A frame shows the items where they were let go before they land, so that their landing
			// starts there: the first callback runs before that frame's styles, the second after them.
			frame = view.requestAnimationFrame(() => {
				frame = view.requestAnimationFrame(() => {
					frame = null;
					land();
				});
			});
		},
		settling: () => phase === 'released' || phase === 'landing',
	};
}
