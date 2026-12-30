import type { UsageSpan } from './usage-clock';
import { makerHue, plainColor, REST_COLOR, type UsageColor, type UsageHue } from './usage-colors';
import {
	USAGE_COST_KINDS,
	type UsageCostKind,
	type UsageDimension,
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

/** How many parts have a color of their own, and how many colors there are for those of one kind. */
const NAMED_SERIES = 5;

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
 * which part stands on which and which of one maker has the stronger color, whatever is shown.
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
 * Which of the colors at hand each of the `named` places has, by where it stands in `ranked`. Every
 * fifth place shares one: of two in sight the lower takes a color that none of the others has.
 */
function turnsOf(ranked: readonly number[], named: ReadonlySet<number>): Map<number, number> {
	const turns = new Map<number, number>();
	const free = new Set(Array.from({ length: NAMED_SERIES }, (_, turn) => turn));
	const without: number[] = [];
	for (const [rank, place] of ranked.entries()) {
		if (!named.has(place)) continue;
		if (free.delete(rank % NAMED_SERIES)) turns.set(place, rank % NAMED_SERIES);
		else without.push(place);
	}
	for (const [index, turn] of [...free].entries()) {
		const place = without[index];
		if (place !== undefined) turns.set(place, turn);
	}
	return turns;
}

/**
 * The colors of the `named` places, which stand on each other in the order of `ranks`. Those of one
 * maker are steps of its color: the first that was used in the time shown has all of it, also while a
 * filter leaves that one out, so that no filter paints the others anew.
 */
function colorsOf(
	members: readonly UsageMember[],
	split: UsageDimension,
	ranks: readonly number[],
	used: Uint8Array,
	named: ReadonlySet<number>,
): Map<number, UsageColor> {
	const ranked = new Map<UsageHue | null, number[]>();
	for (const place of ranks) {
		const member = members[place];
		const hue = member === undefined ? null : makerHue(split, member);
		if (hue !== null && used[place] !== 1) continue;
		const others = ranked.get(hue);
		if (others === undefined) ranked.set(hue, [place]);
		else others.push(place);
	}
	const parts = ranks.filter((place) => named.has(place));
	const colors = new Map<number, UsageColor>();
	for (const [hue, places] of ranked) {
		for (const [place, turn] of turnsOf(places, named)) {
			const part = parts.indexOf(place);
			colors.set(place, hue === null ? plainColor(turn, part) : { hue, part, step: turn });
		}
	}
	return colors;
}

/**
 * Divides the curve of a view that `filters` narrow: the largest members they let through are parts of
 * their own, the others one together.
 */
export function usageSeries(
	table: UsageTable,
	{ buckets, shares, used }: UsageView,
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
		const series = USAGE_COST_KINDS.map((costKind, place) => {
			const [amounts, color] = [amountsOf(new Set([place])), plainColor(place)];
			return { amount: sum(amounts), amounts, color, costKind, kind: 'cost-kind' } as const;
		});
		return {
			colors: new Map(series.map(({ color }, place) => [place, color])),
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
	const colors = colorsOf(table.members[split], split, ranks, used, named);
	const rest = new Set<number>();
	for (const [place] of table.members[split].entries()) {
		if (named.has(place)) continue;
		rest.add(place);
		colors.set(place, REST_COLOR);
	}
	const series: UsageSeries[] = largest.slice(0, NAMED_SERIES).map(({ member, place }) => {
		const amounts = amountsOf(new Set([place]));
		const color = colors.get(place) ?? REST_COLOR;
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
		color: REST_COLOR,
		...(left === null ? { kind: 'rest' } : { kind: 'member', member: left }),
	});
	return { colors, series: series.filter(({ amount }) => amount > 0), split };
}

/**
 * What the curve itself is drawn in, over its parts: the color of the only one, the first plain one
 * where it has none, and nothing over several, which no single color stands for.
 */
export function lineHue({ series }: UsageSeriesList): UsageHue | undefined {
	const [only, ...others] = series;
	if (only === undefined) return plainColor(0).hue;
	return others.length === 0 ? only.color.hue : undefined;
}

/** Orders two members by what they come to in `metric`, the larger first. */
export function larger(left: UsageShare, right: UsageShare, metric: UsageMetric): number {
	// A rate says nothing of how much was used, and that is what an order is for.
	const by = metric === 'cache-rate' ? 'tokens' : metric;
	const amount = ({ sums }: UsageShare): number => metricOf(sums, by) ?? 0;
	return amount(right) - amount(left) || right.sums.tokens - left.sums.tokens;
}
