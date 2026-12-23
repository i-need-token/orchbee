/** How far a value has to move before its row may trade places with another's. */
const SIGNIFICANT_CHANGE = 0.05;

interface OrderedValue {
	readonly key: string;
	/** What the row is sorted by; null for one not known yet, which comes last. */
	readonly value: number | string | null;
	/** Puts new rows of the same value in order, the largest first. */
	readonly weight: number;
}

interface SortOptions {
	readonly descending: boolean;
	/** Whether the rows there keep their places and new ones go last. */
	readonly held: boolean;
	/** The largest change of a number that is still noise, whatever its share. */
	readonly noise: number;
}

/**
 * The order of rows sorted by values that never stand still. A number counts as changed only once it
 * moved by more than its noise and by more than five percent, and rows of the same value keep the
 * order they had, so neighbours do not trade places over nothing.
 */
export class SteadyOrder {
	#descending = true;
	#order: readonly string[] = [];
	#values: ReadonlyMap<string, number | string | null> = new Map();

	sort<Row extends OrderedValue>(
		rows: readonly Row[],
		{ descending, held, noise }: SortOptions,
	): readonly Row[] {
		const turned = descending !== this.#descending;
		this.#descending = descending;
		const places = new Map(this.#order.map((key, index) => [key, index] as const));
		const values = new Map(
			rows.map(({ key, value }) => [key, steady(this.#values.get(key), value, noise)] as const),
		);
		const placeOf = ({ key }: Row): number => places.get(key) ?? Number.MAX_SAFE_INTEGER;
		const sorted = [...rows].sort((left, right) => {
			const byPlace = placeOf(left) - placeOf(right);
			const byValue = compare(
				values.get(left.key) ?? null,
				values.get(right.key) ?? null,
				descending,
			);
			const byBoth = held && !turned ? byPlace || byValue : byValue || byPlace;
			return byBoth || right.weight - left.weight;
		});
		this.#values = values;
		this.#order = sorted.map(({ key }) => key);
		return sorted;
	}

	/** Forgets the places, as sorting by something else begins afresh. */
	reset(): void {
		this.#order = [];
		this.#values = new Map();
	}
}

/** The value to sort by: the one before, until a number changed for good. */
function steady(
	before: number | string | null | undefined,
	now: number | string | null,
	noise: number,
): number | string | null {
	if (typeof before !== 'number' || typeof now !== 'number') return now;
	const share = SIGNIFICANT_CHANGE * Math.max(Math.abs(now), Math.abs(before));
	return Math.abs(now - before) > Math.max(noise, share) ? now : before;
}

function compare(
	first: number | string | null,
	second: number | string | null,
	descending: boolean,
): number {
	if (first === null || second === null) {
		return (first === null ? 1 : 0) - (second === null ? 1 : 0);
	}
	const ascending =
		typeof first === 'string' || typeof second === 'string'
			? String(first).localeCompare(String(second))
			: first - second;
	return descending ? -ascending : ascending;
}
