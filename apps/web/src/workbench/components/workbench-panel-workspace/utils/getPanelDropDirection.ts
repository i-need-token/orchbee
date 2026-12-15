import type { PanelSplitDirection } from '../model/panel-workspace-state';

interface PanelDropPoint {
	readonly x: number;
	readonly y: number;
}

interface PanelDropRect {
	readonly bottom: number;
	readonly height: number;
	readonly left: number;
	readonly right: number;
	readonly top: number;
	readonly width: number;
}

const DROP_EDGE_RATIO = 0.35;

/**
 * How much of a Panel's body each edge takes for a split: a content's drop takes its quarters, as an
 * editor group's edges in VS Code, and so does a whole Panel's with the Area commands.
 */
const QUARTER_EDGE_RATIO = 0.25;

/** Which edges of a Panel take a drop: its quarters, or the 35 % a Panel's drop takes without Areas. */
export type PanelDropEdges = 'quarters' | 'wide';

/**
 * The side of `rect` whose edge `point` is nearest, while it lies within the share of the rect's size
 * that `edges` gives each edge.
 */
export function getPanelDropDirection(
	rect: PanelDropRect,
	point: PanelDropPoint,
	edges: PanelDropEdges = 'wide',
): PanelSplitDirection | null {
	const edgeRatio = edges === 'quarters' ? QUARTER_EDGE_RATIO : DROP_EDGE_RATIO;
	if (rect.width <= 0 || rect.height <= 0) {
		return null;
	}
	const distances = [
		{ direction: 'left', ratio: (point.x - rect.left) / rect.width },
		{ direction: 'right', ratio: (rect.right - point.x) / rect.width },
		{ direction: 'above', ratio: (point.y - rect.top) / rect.height },
		{ direction: 'below', ratio: (rect.bottom - point.y) / rect.height },
	] as const;
	const closestEdge = distances.reduce((closest, candidate) =>
		candidate.ratio < closest.ratio ? candidate : closest,
	);
	return closestEdge.ratio <= edgeRatio ? closestEdge.direction : null;
}
