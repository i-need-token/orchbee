import * as React from 'react';

import {
	dragScrollStep,
	followReorderPress,
	type ReorderGesture,
} from '../../../../../../../../pointer-drag';

/** How far a ring stands from its place; one is held at a time, so none gathers beside another. */
const OFFSET = '--ob-comp-limit-ring-offset';

interface RingDragOptions {
	/** What the rings go by, in the order the rail shows them. */
	readonly keys: readonly string[];
	/** The element that holds the rings, each with its key as `data-limits-ring`. */
	readonly list: React.RefObject<HTMLElement | null>;
	/** Moves a ring to stand above another one, or last for null. */
	readonly onMove: (key: string, before: string | null) => void;
	/** What scrolls the list. */
	readonly scroller: React.RefObject<HTMLElement | null>;
}

/** Lets the pointer put the rings in order, with the motion every sortable list has. */
export function useRingDrag({ keys, list, onMove, scroller }: RingDragOptions): void {
	const gesture = React.useRef<ReorderGesture | null>(null);
	const latest = React.useRef({ keys, onMove });
	React.useLayoutEffect(() => {
		latest.current = { keys, onMove };
	});
	const order = keys.join('\n');
	React.useLayoutEffect(() => gesture.current?.listChanged(), [order]);
	React.useEffect(() => {
		const [root, view] = [list.current, scroller.current];
		if (root === null || view === null) return undefined;
		const rings = (): readonly HTMLElement[] => [
			...root.querySelectorAll<HTMLElement>('[data-limits-ring]'),
		];
		/** A press leaves the keys where they are, as a drag never takes them. */
		const keepKeys = (event: MouseEvent): void => {
			if (event.button === 0) event.preventDefault();
		};
		const onPointerDown = (event: PointerEvent): void => {
			const { target } = event;
			// A touch scrolls them.
			if (event.button !== 0 || !event.isPrimary || event.pointerType === 'touch') return;
			const pressed = rings().find((ring) => target instanceof Node && ring.contains(target));
			if (pressed === undefined) return;
			if (gesture.current !== null) {
				if (!gesture.current.settling()) return;
				gesture.current.dispose();
			}
			let elements = rings();
			let started: ReorderGesture | null = null;
			started = followReorderPress({
				axis: 'block',
				list: root,
				movedElements: () => elements,
				onEnd: () => {
					if (gesture.current === started) gesture.current = null;
				},
				onRelease: ([held = -1], before) => {
					const { keys: now, onMove: move } = latest.current;
					const key = now[held];
					if (key !== undefined) move(key, before === null ? null : (now[before] ?? null));
				},
				press: event,
				properties: { gather: OFFSET, offset: OFFSET },
				scroll: (clientY) => {
					const { top } = view.getBoundingClientRect();
					view.scrollTop += dragScrollStep(clientY - top, view.clientHeight);
				},
				start: () => {
					elements = rings();
					const place = elements.indexOf(pressed);
					return { cargo: null, elements, held: [place], pressed: place };
				},
			});
			gesture.current = started;
		};
		root.addEventListener('pointerdown', onPointerDown);
		root.addEventListener('mousedown', keepKeys);
		return () => {
			root.removeEventListener('pointerdown', onPointerDown);
			root.removeEventListener('mousedown', keepKeys);
			gesture.current?.dispose();
			gesture.current = null;
		};
	}, [list, scroller]);
}
