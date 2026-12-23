/** The band along the top and bottom edges where a drag scrolls VS Code's lists, in CSS pixels. */
const SCROLL_EDGE = 35;

/** The farthest VS Code's lists scroll in one frame of a drag, in CSS pixels. */
const MAX_SCROLL_STEP = 14;

/**
 * How far a drag scrolls a list in one frame, as VS Code's list does, with the pointer `offset` from
 * the top of a view `height` tall: within 35 px of either edge, faster nearer the edge, by up to 14 px.
 */
export function dragScrollStep(offset: number, height: number): number {
	if (offset < SCROLL_EDGE) {
		return Math.max(-MAX_SCROLL_STEP, Math.floor(0.3 * (offset - SCROLL_EDGE)));
	}
	const lowerBand = height - SCROLL_EDGE;
	if (offset > lowerBand) return Math.min(MAX_SCROLL_STEP, Math.floor(0.3 * (offset - lowerBand)));
	return 0;
}
