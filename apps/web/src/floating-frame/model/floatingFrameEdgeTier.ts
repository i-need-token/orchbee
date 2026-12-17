import type { FloatingFrameRegions } from './floatingFrameCover';
import type { FloatingFrameNarrowTier } from './floating-frame-mode';

/**
 * The tier that the frame's left edge, dragged to `x` in the Workbench root, previews: left-expand
 * once the pointer crosses the docked Sidebar's midline, default on the midline's other side.
 */
export function floatingFrameEdgeTier(
	regions: FloatingFrameRegions,
	x: number,
): FloatingFrameNarrowTier {
	const { sidebar } = regions;
	return sidebar !== null && x < (sidebar.left + sidebar.right) / 2 ? 'left-expand' : 'default';
}
