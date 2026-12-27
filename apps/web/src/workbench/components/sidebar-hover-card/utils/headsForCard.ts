/** Where the pointer was in the window, in pixels, and since when, in milliseconds. */
export interface PointerPlace {
	readonly time: number;
	readonly x: number;
	readonly y: number;
}

/** How far above and below a card a hand on its way there may aim, in pixels: a row's height. */
const AIM = 28;

/**
 * Whether the pointer goes from the first of `places` to the last as one goes to `card`, which stands
 * at the side: more across than up or down, and between the lines to the card's near corners. Along
 * the rows and away from the card it only goes through the list.
 */
export function headsForCard(places: readonly PointerPlace[], card: Element | null): boolean {
	const from = places[0];
	const to = places.at(-1);
	if (card === null || from === undefined || to === undefined) return false;
	const { bottom, left, right, top } = card.getBoundingClientRect();
	const across = to.x - from.x;
	const down = to.y - from.y;
	const whole = (from.x < left ? left : right) - from.x;
	const share = across / whole;
	return (
		share > 0 &&
		Math.abs(down) <= Math.abs(across) &&
		down >= (top - AIM - from.y) * share &&
		down <= (bottom + AIM - from.y) * share
	);
}
