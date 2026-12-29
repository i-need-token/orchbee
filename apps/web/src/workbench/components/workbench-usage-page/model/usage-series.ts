import type { UsageSpan } from './usage-clock';
import {
	USAGE_COST_KINDS,
	type UsageCostKind,
	type UsageMember,
	type UsageTable,
} from './usage-table';
import {
	metricOf,
	ownsConversations,
	tokensByMember,
	type UsageFilters,
	type UsageMetric,
	type UsageShare,
	type UsageSplit,
	type UsageView,
} from './usage-view';

/** How many parts have a color of their own; the theme has no more. */
export const NAMED_SERIES = 5;

/** One of the theme's colors for parts, or the gray of what they leave. */
export type UsageColor = number | 'rest';

/** One part of what the curve adds up. */
export type UsageSeries = {
	readonly color: UsageColor;
	/** What it comes to in each bucket. */
	readonly amounts: readonly number[];
	/** What it comes to in all of them. */
	readonly amount: number;
} & (
	| { readonly kind: 'member'; readonly member: UsageMember }
	| { readonly kind: 'cost-kind'; readonly costKind: UsageCostKind }
	/** Several that have no color of their own. */
	| { readonly kind: 'rest' }
);

export interface UsageSeriesList {
	readonly split: UsageSplit;
	/** The parts, the largest first and what is left last; none for a number that has no parts. */
	readonly series: readonly UsageSeries[];
	/** The color of each member of the split, or of each kind of cost, by its place, where parts are. */
	readonly colors: ReadonlyMap<number, UsageColor>;
}

/** Whether what the parts of `split` come to in `metric` adds up to the whole, as layers do. */
export function addsUp(split: UsageSplit, metric: UsageMetric): boolean {
	if (metric === 'cache-rate') return false;
	if (metric === 'conversations') return ownsConversations(split);
	return metric !== 'requests' || split !== 'kind';
}

/**
 * The places of the members of `split` by what they used in `recent`, the most first. It decides
 * which color is whose, whatever is shown.
 */
export function usageRanks(
	table: UsageTable,
	split: UsageSplit,
	recent: UsageSpan,
): readonly number[] {
	if (split === 'kind') return USAGE_COST_KINDS.map((_, place) => place);
	const lately = tokensByMember(table, split, recent);
	const ever = tokensByMember(table, split, { from: table.minute[0] ?? 0, to: recent.to });
	return table.members[split]
		.map((_, place) => place)
		.sort((left, right) => compared(lately, left, right) || compared(ever, left, right));
}

/** Which of two places has more of `amounts`, for a list that starts with the most. */
function compared(amounts: Float64Array, left: number, right: number): number {
	return (amounts[right] ?? 0) - (amounts[left] ?? 0);
}

function sum(amounts: readonly number[]): number {
	return amounts.reduce((all, amount) => all + amount, 0);
}

/**
 * The colors of the `named` places. Each place has one by its rank whatever is shown, which every
 * fifth shares with it: of two in sight the lower takes a color that none of the others has.
 */
function colorsOf(ranks: readonly number[], named: ReadonlySet<number>): Map<number, UsageColor> {
	const colors = new Map<number, UsageColor>();
	const free = new Set(Array.from({ length: NAMED_SERIES }, (_, color) => color));
	const without: number[] = [];
	for (const [rank, place] of ranks.entries()) {
		if (!named.has(place)) continue;
		if (free.delete(rank % NAMED_SERIES)) colors.set(place, rank % NAMED_SERIES);
		else without.push(place);
	}
	for (const [index, color] of [...free].entries()) {
		const place = without[index];
		if (place !== undefined) colors.set(place, color);
	}
	return colors;
}

/**
 * Divides the curve of a view that `filters` narrow: the largest members they let through are parts of
 * their own, the others one together.
 */
export function usageSeries(
	table: UsageTable,
	{ buckets, shares }: UsageView,
	{
		filters,
		metric,
		split,
	}: {
		readonly filters: UsageFilters;
		readonly metric: UsageMetric;
		readonly split: UsageSplit;
	},
	ranks: readonly number[],
): UsageSeriesList {
	const amountsOf = (places: ReadonlySet<number>): readonly number[] =>
		buckets.map(({ parts }) => {
			let amount = 0;
			for (const [place, sums] of parts) {
				if (places.has(place)) amount += metricOf(sums, metric) ?? 0;
			}
			return amount;
		});
	if (!addsUp(split, metric)) return { colors: new Map(), series: [], split };
	if (split === 'kind') {
		const series = USAGE_COST_KINDS.map((costKind, color) => {
			const amounts = amountsOf(new Set([color]));
			return { amount: sum(amounts), amounts, color, costKind, kind: 'cost-kind' } as const;
		});
		return {
			colors: new Map(series.map(({ color }) => [color, color])),
			series: series
				.filter(({ amount }) => amount > 0)
				.sort((left, right) => right.amount - left.amount),
			split,
		};
	}
	const letsThrough = ({ member }: UsageShare): boolean => filters[split]?.has(member.key) ?? true;
	// What a person chose has a color before anything they did not, which keeps its own in the list
	// while there is one left.
	const largest = [...shares[split]].sort(
		(left, right) =>
			Number(letsThrough(right)) - Number(letsThrough(left)) || larger(left, right, metric),
	);
	const named = new Set(largest.slice(0, NAMED_SERIES).map(({ place }) => place));
	const colors = colorsOf(ranks, named);
	const rest = new Set<number>();
	for (const [place] of table.members[split].entries()) {
		if (named.has(place)) continue;
		rest.add(place);
		colors.set(place, 'rest');
	}
	const series: UsageSeries[] = largest.slice(0, NAMED_SERIES).map(({ member, place }) => {
		const amounts = amountsOf(new Set([place]));
		const color = colors.get(place) ?? 'rest';
		return { amount: sum(amounts), amounts, color, kind: 'member', member };
	});
	const amounts = amountsOf(rest);
	const [only, ...others] = largest
		.slice(NAMED_SERIES)
		.filter((share) => letsThrough(share) && (metricOf(share.sums, metric) ?? 0) > 0);
	// Where one is all the rest there is, it has its name.
	const left = only !== undefined && others.length === 0 ? only.member : null;
	series.push({
		amount: sum(amounts),
		amounts,
		color: 'rest',
		...(left === null ? { kind: 'rest' } : { kind: 'member', member: left }),
	});
	return { colors, series: series.filter(({ amount }) => amount > 0), split };
}

/** Orders two members by what they come to in `metric`, the larger first. */
export function larger(left: UsageShare, right: UsageShare, metric: UsageMetric): number {
	// A rate says nothing of how much was used, and that is what an order is for.
	const by = metric === 'cache-rate' ? 'tokens' : metric;
	const amount = ({ sums }: UsageShare): number => metricOf(sums, by) ?? 0;
	return amount(right) - amount(left) || right.sums.tokens - left.sums.tokens;
}
