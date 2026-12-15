import type { WorkbenchFloatingAreaCorner } from '../../../model/WorkbenchFloatingAreaModes';

/** A box in the terminal area, in pixels from its top left corner. */
interface FloatingPipBox {
	readonly height: number;
	readonly left: number;
	readonly top: number;
	readonly width: number;
}

/** A picture in picture card at its corner, as large as it draws. */
interface FloatingPipCard {
	readonly corner: WorkbenchFloatingAreaCorner;
	readonly height: number;
	readonly id: string;
	readonly width: number;
}

/** Where a card stands, in pixels from the terminal area's top left corner. */
export interface FloatingPipPlace {
	readonly left: number;
	readonly top: number;
}

/** The terminal area's size, and how far the cards keep from its edges and from each other. */
interface FloatingPipArea {
	readonly gap: number;
	readonly height: number;
	readonly inset: number;
	readonly width: number;
}

/** Another picture in picture, as the file overlay's, that stays where it stands. */
interface FloatingPipBeside {
	readonly box: FloatingPipBox;
	readonly corner: WorkbenchFloatingAreaCorner;
}

/** The corners in the order their cards take their places; a later one's cards make way. */
const CORNER_ORDER: readonly WorkbenchFloatingAreaCorner[] = [
	'bottom-right',
	'bottom-left',
	'top-right',
	'top-left',
];

/** The other corner of the same side, left or right, which shares that side's height. */
const FACING: Readonly<Record<WorkbenchFloatingAreaCorner, WorkbenchFloatingAreaCorner>> = {
	'bottom-left': 'top-left',
	'bottom-right': 'top-right',
	'top-left': 'bottom-left',
	'top-right': 'bottom-right',
};

/** What measured sizes may be off by, so that boxes exactly a gap apart do not crowd each other. */
const SLACK = 0.5;

/** Whether two boxes come closer to each other than `gap`. */
function crowds(box: FloatingPipBox, other: FloatingPipBox, gap: number): boolean {
	const reach = gap - SLACK;
	return (
		box.left < other.left + other.width + reach &&
		other.left < box.left + box.width + reach &&
		box.top < other.top + other.height + reach &&
		other.top < box.top + box.height + reach
	);
}

/**
 * Where each card stands so that no picture in picture covers another. The cards at a corner stand
 * in a column that grows away from it, beyond `beside` where that stands at the corner, keeping to
 * its side in one column with it. A column reaches at most halfway along its side, left or right,
 * while the other corner of that side holds cards, and along the whole side otherwise; when full,
 * it wraps into a further column inward. A card that would come closer than the gap to a card
 * already placed, or to `beside`, at any corner, starts beyond it instead. Only where no room is
 * left before the terminal area's other side does a column reach past its half, and only where
 * none is left at all does a card stand at its corner over another.
 */
export function placeFloatingPips(
	cards: readonly FloatingPipCard[],
	area: FloatingPipArea,
	beside: FloatingPipBeside | null,
): ReadonlyMap<string, FloatingPipPlace> {
	const { gap, height, inset, width } = area;
	const taken: FloatingPipBox[] = beside === null ? [] : [beside.box];
	const held = new Set(cards.map(({ corner }) => corner));
	const places = new Map<string, FloatingPipPlace>();
	for (const corner of CORNER_ORDER) {
		const top = corner.startsWith('top');
		const left = corner.endsWith('left');
		const own = beside?.corner === corner ? beside.box : null;
		const side =
			own === null ? inset : Math.max(inset, left ? own.left : width - own.left - own.width);
		// How far from the corner's top or bottom a column may reach, first within its share.
		const reaches = held.has(FACING[corner])
			? [(height - gap) / 2, height - inset]
			: [height - inset];
		const farEdge = (box: FloatingPipBox): number =>
			top ? box.top + box.height : height - box.top;
		let column = 0;
		let fromEdge = inset;
		for (const card of cards) {
			if (card.corner !== corner) continue;
			const fromSide = (index: number): number => side + index * (card.width + gap);
			const boxAt = (index: number, distance: number): FloatingPipBox => ({
				height: card.height,
				left: left ? fromSide(index) : width - fromSide(index) - card.width,
				top: top ? distance : height - distance - card.height,
				width: card.width,
			});
			let found: FloatingPipBox | null = null;
			for (const reach of reaches) {
				let index = column;
				let distance = fromEdge;
				while (found === null && fromSide(index) + card.width <= width - inset + SLACK) {
					if (distance + card.height > reach + SLACK) {
						index += 1;
						distance = inset;
						continue;
					}
					const box = boxAt(index, distance);
					const blocker = taken.find((other) => crowds(box, other, gap));
					if (blocker === undefined) {
						found = box;
						column = index;
						fromEdge = distance + card.height + gap;
					} else {
						distance = farEdge(blocker) + gap;
					}
				}
				if (found !== null) break;
			}
			const box = found ?? boxAt(0, inset);
			taken.push(box);
			places.set(card.id, { left: box.left, top: box.top });
		}
	}
	return places;
}

/** Whether two placements put every card in the same place. */
export function sameFloatingPipPlaces(
	left: ReadonlyMap<string, FloatingPipPlace>,
	right: ReadonlyMap<string, FloatingPipPlace>,
): boolean {
	if (left.size !== right.size) return false;
	for (const [id, place] of left) {
		const other = right.get(id);
		if (other?.left !== place.left || other.top !== place.top) return false;
	}
	return true;
}
