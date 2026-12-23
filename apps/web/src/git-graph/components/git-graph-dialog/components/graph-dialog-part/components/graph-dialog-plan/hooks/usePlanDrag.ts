import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

import { followReorderPress, type ReorderGesture } from '../../../../../../../../pointer-drag';

/** How far a commit stands from its place; one is held at a time, so none gathers beside another. */
const OFFSET = '--ob-comp-git-graph-step-offset';

/** What a press inside a commit's row belongs to instead of a drag of the row. */
const CONTROLS = 'textarea, button:not([data-handle])';

interface PlanDragOptions {
	/** The commits by name, in the order the list shows. */
	readonly commits: readonly string[];
	readonly list: RefObject<HTMLElement | null>;
	/** Moves a commit to stand above another one, or last for null. */
	readonly onMove: (commit: string, before: string | null) => void;
	/** What scrolls the list. */
	readonly scroller: RefObject<HTMLElement | null>;
}

/** Lets the pointer reorder the commits being edited, with the motion every sortable list has. */
export function usePlanDrag({
	commits,
	list: listReference,
	onMove,
	scroller: scrollerReference,
}: PlanDragOptions): void {
	const gesture = useRef<ReorderGesture | null>(null);
	const latest = useRef({ commits, onMove });
	useLayoutEffect(() => {
		latest.current = { commits, onMove };
	});
	const order = commits.join(' ');
	useLayoutEffect(() => {
		gesture.current?.listChanged();
		// A commit moved by a key takes the keys with it, maybe out of sight.
		const { activeElement } = document;
		if (activeElement?.matches('[data-handle]') === true) {
			activeElement.scrollIntoView({ block: 'nearest' });
		}
	}, [order]);
	useEffect(() => {
		const list = listReference.current;
		const scroller = scrollerReference.current;
		if (list === null || scroller === null) return undefined;
		const rows = (): readonly HTMLElement[] => [
			...list.querySelectorAll<HTMLElement>(':scope > li'),
		];
		const onPointerDown = (event: PointerEvent): void => {
			const { target } = event;
			if (event.button !== 0 || !event.isPrimary || event.pointerType === 'touch') return;
			if (!(target instanceof Element) || target.closest(CONTROLS) !== null) return;
			const pressed = target.closest<HTMLElement>('li');
			if (pressed === null) return;
			if (gesture.current !== null) {
				if (!gesture.current.settling()) return;
				gesture.current.dispose();
			}
			let elements = rows();
			let started: ReorderGesture | null = null;
			started = followReorderPress({
				axis: 'block',
				list,
				movedElements: () => elements,
				onEnd: () => {
					if (gesture.current === started) gesture.current = null;
				},
				onRelease: ([held = -1], before) => {
					const { commits: now, onMove: move } = latest.current;
					const commit = now[held];
					if (commit !== undefined) move(commit, before === null ? null : (now[before] ?? null));
				},
				press: event,
				properties: { gather: OFFSET, offset: OFFSET },
				scroll: (clientY) => {
					// The faster the farther in the pointer goes.
					const bounds = scroller.getBoundingClientRect();
					const edge = Math.min(pressed.offsetHeight, bounds.height / 4);
					const above = Math.min(edge, bounds.top + edge - clientY);
					const below = Math.min(edge, clientY - (bounds.bottom - edge));
					if (above > 0) scroller.scrollTop -= Math.ceil(above / 4);
					else if (below > 0) scroller.scrollTop += Math.ceil(below / 4);
				},
				start: () => {
					elements = rows();
					const place = elements.indexOf(pressed);
					return { cargo: null, elements, held: [place], pressed: place };
				},
			});
			gesture.current = started;
		};
		list.addEventListener('pointerdown', onPointerDown);
		return () => {
			list.removeEventListener('pointerdown', onPointerDown);
			gesture.current?.dispose();
			gesture.current = null;
		};
	}, [listReference, scrollerReference]);
}
