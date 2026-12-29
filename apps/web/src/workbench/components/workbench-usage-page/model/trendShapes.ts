import type { WorkbenchUsageChart } from '../../../../workbench-layout-storage';
import type { UsageColor, UsageSeries, UsageSeriesList } from './usage-series';
import { metricOf, type UsageMetric, type UsageView } from './usage-view';

/** Where the curve is drawn: from `top` down to `height`, over the whole `width`. */
export interface TrendRoom {
	readonly height: number;
	/** The room above the highest point. */
	readonly top: number;
	readonly width: number;
	/** How many lines the grid has at most. */
	readonly lines: number;
}

interface TrendTick {
	readonly amount: number;
	readonly y: number;
}

/** One curve through all buckets, or a bar for each. */
export type TrendForm = WorkbenchUsageChart['form'];

/** A chart in the coordinates of its room, as paths that a page and a canvas both draw. */
export interface TrendShapes {
	/** Where each bucket stands. */
	readonly xs: readonly number[];
	/** How far to both sides of there it reaches: not at all on a curve, which leads through it. */
	readonly reach: number;
	/** How high its amount does; null for one that says nothing. */
	readonly ys: readonly (number | null)[];
	/** The curve of the whole; none for bars, whose parts end where the whole does. */
	readonly line: string;
	/** What the parts come to, each on the one before it. */
	readonly layers: readonly { readonly color: UsageColor; readonly path: string }[];
	readonly ticks: readonly TrendTick[];
	/** The bucket with the most; null where that says nothing. */
	readonly peak: number | null;
	/**
	 * Where the first and the last bucket are whole: beyond, the line leads to a time that is cut
	 * short, whose amount is not to be taken for a change.
	 */
	readonly whole: { readonly from: number; readonly to: number };
}

type Point = readonly [x: number, y: number];

/** A rate over less than this share of the average use says nothing and would stretch the axis. */
const LEAST_USE = 0.01;
const RATE_STEP = 0.05;
/** What the steps of a grid are multiples of, by a power of ten. */
const ROUND_STEPS = [1, 2, 2.5, 5, 10] as const;
const ROUNDING = 1e-9;
/** How much of its bucket's room a bar fills, how wide it gets, and what always parts it from the next. */
const BAR = { fill: 0.72, gap: 1, most: 44 } as const;
/** How round a bar ends, what shows between two parts of it, and how high a part is that anyone sees. */
const BAR_END = 4;
const BAR_SEAM = 1;
const LEAST_PART = 0.5;

function drawn(value: number): string {
	return value.toFixed(1);
}

/** A smooth line through `points` that never swings past one of them. */
function smooth(points: readonly Point[]): string {
	const [first, ...others] = points;
	if (first === undefined) return '';
	const slopes = others.map(([x, y], index) => {
		const [beforeX, beforeY] = points[index] ?? first;
		return (y - beforeY) / (x - beforeX);
	});
	const leans = points.map((_, index) => {
		const [before, after] = [slopes[index - 1], slopes[index]];
		if (before === undefined) return after ?? 0;
		if (after === undefined) return before;
		return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
	});
	let path = `M${drawn(first[0])} ${drawn(first[1])}`;
	let [fromX, fromY] = first;
	for (const [index, [x, y]] of others.entries()) {
		const third = (x - fromX) / 3;
		const out = fromY + (leans[index] ?? 0) * third;
		const into = y - (leans[index + 1] ?? 0) * third;
		path += `C${drawn(fromX + third)} ${drawn(out)} ${drawn(x - third)} ${drawn(into)} ${drawn(x)} ${drawn(y)}`;
		[fromX, fromY] = [x, y];
	}
	return path;
}

/** The points in runs without a gap. */
function runsOf(points: readonly (Point | null)[]): readonly (readonly Point[])[] {
	const runs: Point[][] = [];
	let run: Point[] | null = null;
	for (const point of points) {
		if (point === null) run = null;
		else if (run === null) runs.push((run = [point]));
		else run.push(point);
	}
	return runs;
}

/** Round amounts above `low`, as many as `lines` allows. */
function tickAmounts(
	low: number,
	high: number,
	lines: number,
	metric: UsageMetric,
): readonly number[] {
	const power = 10 ** Math.floor(Math.log10((high - low) / lines));
	const countable = metric === 'requests' || metric === 'conversations';
	const step = [...ROUND_STEPS, 20, 50]
		.map((round) => round * power)
		.find(
			(size) =>
				(!countable || Number.isInteger(size)) &&
				// A line of the rate stands at a whole percentage.
				(metric !== 'cache-rate' || Math.abs(size * 100 - Math.round(size * 100)) < ROUNDING) &&
				(high - low) / size < lines + 1,
		);
	if (step === undefined) return [];
	const amounts: number[] = [];
	for (
		let amount = Math.ceil(low / step + ROUNDING) * step;
		amount <= high + ROUNDING;
		amount += step
	) {
		amounts.push(amount);
	}
	return amounts;
}

interface Bar {
	readonly from: number;
	readonly to: number;
	/** Where the whole of it ends, and how round. */
	readonly top: number;
	readonly round: number;
}

/** What lies between `foot` and `head` of a bar: its round corners go through all parts they meet. */
function barPart({ from, round, to, top }: Bar, head: number, foot: number): string {
	const bend = top + round;
	const inset = (y: number): number =>
		round - Math.sqrt(round ** 2 - Math.min(round, Math.max(0, bend - y)) ** 2);
	const shoulder = Math.max(head, Math.min(foot, bend));
	const corner = `A${drawn(round)} ${drawn(round)} 0 0 1`;
	return [
		`M${drawn(from + inset(foot))} ${drawn(foot)}V${drawn(shoulder)}`,
		`${corner} ${drawn(from + inset(head))} ${drawn(head)}`,
		`H${drawn(to - inset(head))}`,
		`${corner} ${drawn(to - inset(shoulder))} ${drawn(shoulder)}`,
		`V${drawn(foot)}z`,
	].join('');
}

/** Part after part, each from where the one below it ends: the strongest color stands at the ground. */
function stackedParts(
	parts: readonly Pick<UsageSeries, 'amounts' | 'color'>[],
	count: number,
): readonly {
	readonly below: readonly number[];
	readonly color: UsageColor;
	readonly over: readonly number[];
}[] {
	const place = (color: UsageColor): number => (color === 'rest' ? Infinity : color);
	let below: readonly number[] = Array.from({ length: count }, () => 0);
	return [...parts]
		.sort((left, right) => place(left.color) - place(right.color))
		.map(({ amounts, color }) => {
			const over = below.map((amount, index) => amount + (amounts[index] ?? 0));
			const part = { below, color, over };
			below = over;
			return part;
		});
}

interface TrendOptions {
	readonly form: TrendForm;
	readonly metric: UsageMetric;
	/** Whether older records are still being read. */
	readonly partial: boolean;
}

/**
 * Draws how `metric` went. While older records are still being read, it begins with the first bucket
 * that has any: what was not read yet is not nothing. The parts stand on each other in the order of
 * their colors, the strongest at the ground, whichever is the largest in the time shown.
 */
export function trendShapes(
	{ buckets, total }: UsageView,
	{ series }: UsageSeriesList,
	{ form, metric, partial }: TrendOptions,
	{ height, lines, top, width }: TrendRoom,
): TrendShapes {
	const count = buckets.length;
	const bars = form === 'bars';
	const rate = metric === 'cache-rate';
	const began = partial ? buckets.findIndex(({ sums }) => sums.requests > 0) : 0;
	const least = rate ? (total.tokens / count) * LEAST_USE : 0;
	const amounts = buckets.map(({ sums }, index) =>
		index < began || sums.tokens < least ? null : metricOf(sums, metric),
	);
	const known = amounts.filter((amount) => amount !== null);
	const most = known.reduce((largest, amount) => Math.max(largest, amount), 0);
	const lowest = known.reduce((smallest, amount) => Math.min(smallest, amount), 1);
	// The rates of most days lie close together, so the axis of their curve begins a little below the
	// lowest; the length of a bar tells its amount only from nothing on.
	const low = rate && !bars ? Math.max(0, Math.floor(lowest / RATE_STEP - 0.2) * RATE_STEP) : 0;
	const high = rate ? 1 : most || 1;
	const yOf = (amount: number): number =>
		top + (height - top) * (1 - (amount - low) / (high - low));
	const slot = width / count;
	const xs = buckets.map((_, index) => {
		if (bars) return (index + 0.5) * slot;
		return count === 1 ? width / 2 : (index / (count - 1)) * width;
	});
	const point = (amount: number | null, index: number): Point | null =>
		amount === null ? null : [xs[index] ?? 0, yOf(amount)];
	// A number that has no parts is a bar of one.
	const whole = { amounts: amounts.map((amount) => amount ?? 0), color: 0 };
	const stacked = stackedParts(bars && series.length === 0 ? [whole] : series, count);
	const edge = (heights: readonly number[]): Point[] =>
		heights.map((amount, index): Point => [xs[index] ?? 0, yOf(amount)]).slice(began);
	const wide = Math.max(1, Math.min(BAR.most, slot * BAR.fill, slot - BAR.gap));
	const outlines = (stacked.at(-1)?.over ?? []).map((amount, index): Bar => {
		const [center, end] = [xs[index] ?? 0, yOf(amount)];
		const round = Math.min(BAR_END, wide / 2, height - end);
		return { from: center - wide / 2, round, to: center + wide / 2, top: end };
	});
	const barsOf = (over: readonly number[], below: readonly number[]): string =>
		outlines
			.map((outline, index) => {
				const [end, foot] = [yOf(over[index] ?? 0), yOf(below[index] ?? 0)];
				// What nobody sees above it leaves no seam either.
				const head = end - outline.top < LEAST_PART ? outline.top : Math.min(foot, end + BAR_SEAM);
				return foot - head < LEAST_PART || index < began ? '' : barPart(outline, head, foot);
			})
			.join('');
	const cutAt = (index: number): boolean => count > 1 && !bars && buckets[index]?.cut !== null;
	return {
		layers: stacked.map(({ below, color, over }) => {
			if (bars) return { color, path: barsOf(over, below) };
			const path =
				count < 2 ? '' : `${smooth(edge(over))}L${smooth(edge(below).reverse()).slice(1)}z`;
			return { color, path };
		}),
		line: bars ? '' : runsOf(amounts.map(point)).map(smooth).join(''),
		peak: rate || most === 0 || count < 3 ? null : amounts.indexOf(most),
		reach: bars ? slot / 2 : 0,
		ticks: tickAmounts(low, high, lines, metric).map((amount) => ({ amount, y: yOf(amount) })),
		whole: {
			from: cutAt(0) ? (xs[1] ?? 0) : 0,
			to: cutAt(count - 1) ? (xs[count - 2] ?? width) : width,
		},
		xs,
		ys: amounts.map((amount) => (amount === null ? null : yOf(amount))),
	};
}
