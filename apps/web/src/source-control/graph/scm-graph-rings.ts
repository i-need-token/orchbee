import type { ScmGraphDrawing } from './scm-graph-drawing';
import type { ScmGraphColor } from './scm-graph-lanes';

/** A ring of a row's circle, filled from its middle where it has no inner radius. */
export interface ScmGraphRing {
	readonly color: ScmGraphColor;
	readonly dashed: boolean;
	readonly inner: number;
	readonly outer: number;
}

/**
 * What shows of a row's circles, each over the one before it. What they draw in the background's
 * color is left open instead, so that a hovered or selected row shows its own background there.
 */
export function scmGraphRings(circles: ScmGraphDrawing['circles']): readonly ScmGraphRing[] {
	let rings: readonly ScmGraphRing[] = [];
	for (const { fill, radius, stroke, strokeWidth } of circles) {
		const edge = radius - strokeWidth / 2;
		const outer = radius + strokeWidth / 2;
		const below = rings.flatMap((ring) =>
			ring.outer <= outer ? [] : [{ ...ring, inner: Math.max(ring.inner, outer) }],
		);
		const filled =
			fill === null || edge <= 0 ? [] : [{ color: fill, dashed: false, inner: 0, outer: edge }];
		const outlined = stroke === null ? [] : [{ color: stroke, dashed: true, inner: edge, outer }];
		rings = [...below, ...filled, ...outlined];
	}
	return rings;
}

/** How far from their middle the circles of a row hide its lanes. */
export function scmGraphReach(circles: ScmGraphDrawing['circles']): number {
	return Math.max(0, ...circles.map(({ radius, strokeWidth }) => radius + strokeWidth / 2));
}
