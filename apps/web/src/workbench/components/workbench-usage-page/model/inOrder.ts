/** What goes by one key or by several. */
interface Keyed {
	readonly keys: readonly string[];
}

/**
 * `entries` as `order` has their keys. Those it knows nothing of stay among themselves as they are and
 * stand at the place `others` of it, by itself at the end.
 */
export function inOrder<Entry extends Keyed>(
	entries: readonly Entry[],
	order: readonly string[],
	others = order.length,
): readonly Entry[] {
	const placeOf = ({ keys }: Entry): number => {
		const place = order.findIndex((key) => keys.includes(key));
		return place < 0 ? others : place;
	};
	return [...entries].sort((left, right) => placeOf(left) - placeOf(right));
}
