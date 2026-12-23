/** How far a value has to move before its row may trade places with another's. */
const SIGNIFICANT_CHANGE = 0.05;

interface OrderedValue {
	readonly key: string;
	/** What the row is sorted by; null for one not known yet, which comes last. */
	readonly value: number | string | null;
}

/**
 * The order of rows sorted by values that never stand still. A number counts as changed only once it
 * moved by more than five percent, and rows of the same value keep the order they had, so neighbours
 * do not trade places over noise. While `held`, the rows there keep their places and new ones go last.
 */
export class SteadyOrder {
	#descending = true;
	#order: readonly string[] = [];
	#values: ReadonlyMap<string, number | string | null> = new Map();

	sort<Row extends OrderedValue>(
		rows: readonly Row[],
		{ descending, held }: { readonly descending: boolean; readonly held: boolean },
	): readonly Row[] {
		const turned = descending !== this.#descending;
		this.#descending = descending;
		const places = new Map(this.#order.map((key, index) => [key, index] as const));
		const values = new Map(
			rows.map(({ key, value }) => [key, steady(this.#values.get(key), value)] as const),
		);
		const placeOf = ({ key }: Row): number => places.get(key) ?? Number.MAX_SAFE_INTEGER;
		const sorted = [...rows].sort((left, right) => {
			const byPlace = placeOf(left) - placeOf(right);
			if (held && !turned) return byPlace;
			const first = values.get(left.key) ?? null;
			const second = values.get(right.key) ?? null;
			return compare(first, second, descending) || byPlace;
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

/** The value to sort by: the one before, while a number stays within five percent of it. */
function steady(
	before: number | string | null | undefined,
	now: number | string | null,
): number | string | null {
	if (typeof before !== 'number' || typeof now !== 'number') return now;
	return Math.abs(now - before) > SIGNIFICANT_CHANGE * Math.max(Math.abs(now), Math.abs(before))
		? now
		: before;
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
