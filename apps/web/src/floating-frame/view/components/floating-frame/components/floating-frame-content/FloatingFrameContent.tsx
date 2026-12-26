import { useMemoizedFn } from '@orchbee/foundation/react';
import type { PointerEvent, ReactNode, RefObject } from 'react';

import {
	moveFloatingFrame,
	type FloatingFrameBox,
	type FloatingFrameRegions,
} from '../../../../../model';
import { useFloatingFrameGesture } from '../../hooks/useFloatingFrameGesture';
import styles from './FloatingFrameContent.module.css';

/** The row of the frame's content whose blank space a drag moves the frame by. */
const HANDLE = '[data-floating-frame-handle]';
/** What takes a press of its own in that row: a Tab, a group's name, a button or a field. */
const NOT_BLANK =
	'[role="tab"], [role="button"], button, a, input, select, textarea, [data-tab-id], [data-group-id]';

interface FloatingFrameContentProps {
	/** Where the open frame shows, which a move starts from. */
	readonly box: FloatingFrameBox;
	readonly children: ReactNode;
	/** The frame, which a move carries until the release keeps where it landed. */
	readonly frameReference: RefObject<HTMLElement | null>;
	/** Keeps where a move left the frame. */
	readonly keep: (regions: FloatingFrameRegions, landed: FloatingFrameBox) => void;
	/** Whether the frame moves: open, and not expanded. */
	readonly movable: boolean;
	/** What the frame lies over, which bounds a move. */
	readonly regions: FloatingFrameRegions;
}

/**
 * The frame's rows and content. A drag that starts on the blank space of the row the content marks
 * with `data-floating-frame-handle` moves the open frame once the pointer travels past the Tab
 * Strip's 10 px, anywhere below the 36px row, and the release keeps where it landed. A press that
 * stays where it is leaves the row its click and its double click. The press gives the frame the
 * keys where they were outside it, as a press on a desktop window's title does.
 */
export function FloatingFrameContent({
	box,
	children,
	frameReference,
	keep,
	movable,
	regions,
}: FloatingFrameContentProps): ReactNode {
	const gesture = useFloatingFrameGesture({ box, frameReference, regions });
	const press = useMemoizedFn((event: PointerEvent<HTMLDivElement>) => {
		const { target } = event;
		if (!movable || !(target instanceof Element)) return;
		const handle = target.closest(HANDLE);
		if (handle === null || !event.currentTarget.contains(handle)) return;
		const control = target.closest(NOT_BLANK);
		if (control !== null && handle.contains(control)) return;
		if (!gesture.follow(event, { boxAt: moveFloatingFrame, keep, kind: 'move' })) return;
		// A followed press moves no focus by itself.
		const frame = frameReference.current;
		if (frame !== null && !frame.contains(frame.ownerDocument.activeElement)) {
			frame.focus({ preventScroll: true });
		}
	});
	return (
		<div className={styles['content']} data-slot='floating-frame-content' onPointerDown={press}>
			{children}
		</div>
	);
}
