import { useMemoizedFn } from '@orchbee/foundation/react';
import { useState, type PointerEvent, type ReactNode, type RefObject } from 'react';

import {
	FILE_OVERLAY_PIP_HANDLES,
	fileOverlayPipPosition,
	fileOverlayPipSize,
	resizeFileOverlayPip,
	type FileOverlayBox,
	type FileOverlayPipHandle,
	type FileOverlayPipPosition,
	type FileOverlayPipSize,
	type FileOverlayRegions,
} from '../../../../../../../model';
import { useFileOverlayPipGesture } from '../../hooks/useFileOverlayPipGesture';
import styles from './FileOverlayPipEdges.module.css';

interface FileOverlayPipEdgesProps {
	/** Where picture-in-picture shows. */
	readonly box: FileOverlayBox;
	/** The frame, which a resize sizes until the release keeps the result. */
	readonly frameReference: RefObject<HTMLElement | null>;
	/** What the overlay lies over, which bounds a resize. */
	readonly regions: FileOverlayRegions;
	/** Keeps where and how large a resize left picture-in-picture. */
	readonly resize: (position: FileOverlayPipPosition, size: FileOverlayPipSize) => void;
}

/**
 * Picture-in-picture's four sides and four corners, which resize it by dragging: the sides a side or
 * corner holds follow the pointer and the others stay, picture-in-picture keeping inside the window
 * below the 36px row and no smaller than 200 × 120 px. The release keeps that size for every
 * Workspace on this device, and Esc puts it back. Like the frame's left edge, they answer the pointer
 * only.
 */
export function FileOverlayPipEdges({
	box,
	frameReference,
	regions,
	resize,
}: FileOverlayPipEdgesProps): ReactNode {
	const [held, setHeld] = useState<FileOverlayPipHandle | null>(null);
	const gesture = useFileOverlayPipGesture({ box, frameReference, regions });
	const press = useMemoizedFn(
		(event: PointerEvent<HTMLDivElement>, handle: FileOverlayPipHandle): void => {
			const following = gesture.follow(event, {
				boxAt: (current, origin, deltaX, deltaY) =>
					resizeFileOverlayPip(current, origin, handle, deltaX, deltaY),
				keep: (current, landed) =>
					resize(fileOverlayPipPosition(current, landed), fileOverlayPipSize(landed)),
				kind: 'resize',
				onEnd: () => setHeld(null),
			});
			if (following) setHeld(handle);
		},
	);
	return (
		<>
			{FILE_OVERLAY_PIP_HANDLES.map((handle) => (
				<div
					aria-hidden='true'
					className={styles['edge']}
					data-edge={handle}
					data-slot='file-overlay-pip-edge'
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
