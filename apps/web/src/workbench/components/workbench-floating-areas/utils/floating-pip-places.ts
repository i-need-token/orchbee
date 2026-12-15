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
	/** How much of the card, from its top, shows its name: that row, with as much room below it. */
	readonly head: number;
	readonly height: number;
	readonly id: string;
	readonly width: number;
}

/** Where a card stands, in pixels from the terminal area's top left corner. */
export interface FloatingPipPlace {
	readonly left: number;
	/** Whether the card found no room and stands over the others, drawn above them. */
	readonly over: boolean;
	readonly top: number;
}

/** A card that stands somewhere, as far as another one may cover it. */
interface FloatingPipShown {
	readonly box: FloatingPipBox;
	readonly head: number;
	readonly over: boolean;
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

/**
 * Whether `card`, standing over the others with its top left corner at `left`, `top`, and `other`
 * would hide a name: such a card is drawn above every card that found room, and above the other
 * cards over the others that stand higher up, so the higher one's name must stay clear.
 */
function hidesName(
	card: FloatingPipCard,
	left: number,
	top: number,
	{ box, head, over }: FloatingPipShown,
): boolean {
	if (left >= box.left + box.width - SLACK || box.left >= left + card.width - SLACK) return false;
	if (!over) return top < box.top + head - SLACK && box.top < top + card.height - SLACK;
	return top >= box.top ? top < box.top + head - SLACK : box.top < top + card.head - SLACK;
}

/**
 * Where a card with no room left, standing over the others at `left`, stands along its side: from
 * its corner's top or bottom edge, as far as it takes for every name to show, its own and each
 * other card's in `shown`; null where the terminal area ends first. Each move clears one card for
 * good, so it ends after a move for each card at most.
 */
function overTop(
	card: FloatingPipCard,
	left: number,
	fromTop: boolean,
	shown: readonly FloatingPipShown[],
	{ height, inset }: FloatingPipArea,
): number | null {
	let top = fromTop ? inset : height - inset - card.height;
	for (let moves = 0; moves <= shown.length; moves += 1) {
		if (top < inset - SLACK || top + card.height > height - inset + SLACK) return null;
		const other = shown.find((each) => hidesName(card, left, top, each));
		if (other === undefined) return top;
		if (fromTop) top = other.box.top + other.head;
		else top = other.box.top - (other.over ? card.head : card.height);
	}
	return null;
}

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
 * left before the terminal area's other side does a column reach past its half. A card with no room
 * left at all stands over the others, drawn above them and `beside`, at its corner's side and away
 * from its corner's edge as far as it takes to leave every card's name clear, its own included:
 * such cards along one edge step away from it by a name's height each, the lower drawn above the
 * higher. Where that runs out of room, it stands as far as the cards over the others alone leave
 * it, and else at the far end of its side.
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
	const shown: FloatingPipShown[] = [];
	const over: FloatingPipCard[] = [];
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
			if (found === null) {
				over.push(card);
				continue;
			}
			taken.push(found);
			shown.push({ box: found, head: card.head, over: false });
			places.set(card.id, { left: found.left, over: false, top: found.top });
		}
	}
	for (const card of over) {
		const fromTop = card.corner.startsWith('top');
		const left = card.corner.endsWith('left') ? inset : Math.max(inset, width - inset - card.width);
		const top =
			overTop(card, left, fromTop, shown, area) ??
			overTop(
				card,
				left,
				fromTop,
				shown.filter((each) => each.over),
				area,
			) ??
			(fromTop ? Math.max(inset, height - inset - card.height) : inset);
		shown.push({
			box: { height: card.height, left, top, width: card.width },
			head: card.head,
			over: true,
		});
		places.set(card.id, { left, over: true, top });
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
		if (other?.left !== place.left || other.top !== place.top || other.over !== place.over) {
			return false;
		}
	}
	return true;
}
