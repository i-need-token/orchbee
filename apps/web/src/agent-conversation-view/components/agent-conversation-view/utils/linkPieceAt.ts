/** A point in the window. */
export interface WindowPoint {
	readonly x: number;
	readonly y: number;
}

/**
 * The box of the piece of `link` at `point`, since one over two lines has two, or of its first where
 * there is no point; null for a link that does not show.
 */
export function linkPieceAt(link: HTMLElement, point: WindowPoint | null): DOMRect | null {
	const pieces = [...link.getClientRects()].filter(({ width }) => width > 0);
	const away = ({ bottom, left, right, top }: DOMRect): number =>
		point === null
			? 0
			: Math.max(left - point.x, point.x - right, 0) + Math.max(top - point.y, point.y - bottom, 0);
	return pieces.reduce<DOMRect | null>(
		(nearest, piece) => (nearest === null || away(piece) < away(nearest) ? piece : nearest),
		null,
	);
}
