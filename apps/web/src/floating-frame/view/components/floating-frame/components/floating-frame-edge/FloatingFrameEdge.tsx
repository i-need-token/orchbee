import type { CSSProperties, ReactNode } from 'react';

import {
	floatingFrameCover,
	type FloatingFrameModeEvent,
	type FloatingFrameNarrowTier,
	type FloatingFrameRegions,
} from '../../../../../model';
import { useFloatingFrameEdgeDrag } from './hooks/useFloatingFrameEdgeDrag';
import styles from './FloatingFrameEdge.module.css';

interface FloatingFrameEdgeProps {
	readonly dispatch: (event: FloatingFrameModeEvent) => void;
	/** What the frame lies over, which places the preview and the Sidebar's midline. */
	readonly regions: FloatingFrameRegions;
	/** The open frame's tier. */
	readonly tier: FloatingFrameNarrowTier;
}

/**
 * The frame's left edge while the window offers left-expand. A drag never resizes the frame: a
 * preview frame shows the tier the release chooses, left-expand once the pointer crosses the
 * Sidebar's midline and default once it crosses back, and Esc leaves the tier as it was.
 */
export function FloatingFrameEdge({ dispatch, regions, tier }: FloatingFrameEdgeProps): ReactNode {
	const { onPointerDown, preview } = useFloatingFrameEdgeDrag({
		choose: (chosen) => {
			if (chosen !== tier) dispatch({ tier: chosen, type: 'tier-chosen' });
		},
		regions,
		tier,
	});
	const previewCover = preview === null ? null : floatingFrameCover(regions, preview);
	return (
		<>
			<div
				aria-hidden='true'
				className={styles['edge']}
				data-held={preview === null ? undefined : ''}
				data-slot='floating-frame-edge'
				onPointerDown={onPointerDown}
			/>
			{previewCover === null ? null : (
				<>
					<div aria-hidden='true' className={styles['shield']} />
					<div
						aria-hidden='true'
						className={styles['preview']}
						data-slot='floating-frame-edge-preview'
						style={
							{
								'--ob-comp-floating-frame-cover-block-size': `${previewCover.height}px`,
								'--ob-comp-floating-frame-cover-block-start': `${previewCover.top}px`,
								'--ob-comp-floating-frame-cover-inline-size': `${previewCover.width}px`,
								'--ob-comp-floating-frame-cover-inline-start': `${previewCover.left}px`,
							} satisfies CSSProperties
						}
					/>
				</>
			)}
		</>
	);
}
