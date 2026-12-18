import { useMemoizedFn } from '@orchbee/foundation/react';
import { useState, type PointerEvent, type ReactNode, type RefObject } from 'react';

import {
	FLOATING_FRAME_HANDLES,
	type FloatingFrameBox,
	type FloatingFrameHandle,
	type FloatingFrameRegions,
} from '../../../../../model';
import { useFloatingFrameGesture } from '../../hooks/useFloatingFrameGesture';
import styles from './FloatingFrameEdges.module.css';

interface FloatingFrameEdgesProps {
	/** Where the frame shows. */
	readonly box: FloatingFrameBox;
	/** The frame, which a resize sizes until the release keeps the result. */
	readonly frameReference: RefObject<HTMLElement | null>;
	/** Keeps where and how large a resize left the frame. */
	readonly keep: (regions: FloatingFrameRegions, landed: FloatingFrameBox) => void;
	/** What the frame lies over, which bounds a resize. */
	readonly regions: FloatingFrameRegions;
	/** Puts the frame back at the size it first shows at, as a double click on a side or corner does. */
	readonly reset?: (() => void) | undefined;
	/** Where the frame goes for the pointer's travel on a side or corner from where it showed. */
	readonly resizeAt: (
		regions: FloatingFrameRegions,
		origin: FloatingFrameBox,
		handle: FloatingFrameHandle,
		deltaX: number,
		deltaY: number,
	) => FloatingFrameBox;
}

/**
 * The frame's four sides and four corners, which resize it by dragging: the sides a side or corner
 * holds follow the pointer and the others stay, within what bounds the frame and no smaller than its
 * least size. The release keeps that size for every Workspace on this device, Esc puts it back, and a
 * double click, where the frame has a size it first shows at, returns it there. They answer the
 * pointer only.
 */
export function FloatingFrameEdges({
	box,
	frameReference,
	keep,
	regions,
	reset,
	resizeAt,
}: FloatingFrameEdgesProps): ReactNode {
	const [held, setHeld] = useState<FloatingFrameHandle | null>(null);
	const gesture = useFloatingFrameGesture({ box, frameReference, regions });
	// The resize pointer shows everywhere once the pointer travels, so a press that stays where it is
	// leaves the side or corner under it, and a second press there makes the double click.
	const press = useMemoizedFn(
		(event: PointerEvent<HTMLDivElement>, handle: FloatingFrameHandle): void => {
			gesture.follow(event, {
				boxAt: (current, origin, deltaX, deltaY) =>
					resizeAt(current, origin, handle, deltaX, deltaY),
				keep,
				kind: 'resize',
				onEnd: () => setHeld(null),
				onStart: () => setHeld(handle),
			});
		},
	);
	return (
		<>
			{FLOATING_FRAME_HANDLES.map((handle) => (
				<div
					aria-hidden='true'
					className={styles['edge']}
					data-edge={handle}
					data-slot='floating-frame-edge'
					key={handle}
					onDoubleClick={reset === undefined ? undefined : () => reset()}
					onPointerDown={(event) => press(event, handle)}
				/>
			))}
			{held === null ? null : (
				<div aria-hidden='true' className={styles['shield']} data-edge={held} />
			)}
		</>
	);
}
