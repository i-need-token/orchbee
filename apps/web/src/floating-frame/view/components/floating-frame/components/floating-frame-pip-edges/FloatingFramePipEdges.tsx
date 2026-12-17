import { useMemoizedFn } from '@orchbee/foundation/react';
import { useState, type PointerEvent, type ReactNode, type RefObject } from 'react';

import {
	FLOATING_FRAME_PIP_HANDLES,
	floatingFramePipPosition,
	floatingFramePipSize,
	resizeFloatingFramePip,
	type FloatingFrameBox,
	type FloatingFramePipHandle,
	type FloatingFramePipPosition,
	type FloatingFramePipSize,
	type FloatingFrameRegions,
} from '../../../../../model';
import { useFloatingFramePipGesture } from '../../hooks/useFloatingFramePipGesture';
import styles from './FloatingFramePipEdges.module.css';

interface FloatingFramePipEdgesProps {
	/** Where picture-in-picture shows. */
	readonly box: FloatingFrameBox;
	/** The frame, which a resize sizes until the release keeps the result. */
	readonly frameReference: RefObject<HTMLElement | null>;
	/** What the frame lies over, which bounds a resize. */
	readonly regions: FloatingFrameRegions;
	/** Keeps where and how large a resize left picture-in-picture. */
	readonly resize: (position: FloatingFramePipPosition, size: FloatingFramePipSize) => void;
}

/**
 * Picture-in-picture's four sides and four corners, which resize it by dragging: the sides a side or
 * corner holds follow the pointer and the others stay, picture-in-picture keeping inside the
 * terminal area and no smaller than 200 × 120 px. The release keeps that size for every
 * Workspace on this device, and Esc puts it back. Like the frame's left edge, they answer the pointer
 * only.
 */
export function FloatingFramePipEdges({
	box,
	frameReference,
	regions,
	resize,
}: FloatingFramePipEdgesProps): ReactNode {
	const [held, setHeld] = useState<FloatingFramePipHandle | null>(null);
	const gesture = useFloatingFramePipGesture({ box, frameReference, regions });
	const press = useMemoizedFn(
		(event: PointerEvent<HTMLDivElement>, handle: FloatingFramePipHandle): void => {
			const following = gesture.follow(event, {
				boxAt: (current, origin, deltaX, deltaY) =>
					resizeFloatingFramePip(current, origin, handle, deltaX, deltaY),
				keep: (current, landed) =>
					resize(floatingFramePipPosition(current, landed), floatingFramePipSize(landed)),
				kind: 'resize',
				onEnd: () => setHeld(null),
			});
			if (following) setHeld(handle);
		},
	);
	return (
		<>
			{FLOATING_FRAME_PIP_HANDLES.map((handle) => (
				<div
					aria-hidden='true'
					className={styles['edge']}
					data-edge={handle}
					data-slot='floating-frame-pip-edge'
					key={handle}
					onPointerDown={(event) => press(event, handle)}
				/>
			))}
			{held === null ? null : (
				<div aria-hidden='true' className={styles['shield']} data-edge={held} />
			)}
		</>
	);
}
