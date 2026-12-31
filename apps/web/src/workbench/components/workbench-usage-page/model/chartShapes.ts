import type { ChartRoom, ChartShapes } from './chart-shapes';
import { hairGrain } from './hairGrain';
import { hairShapes } from './hairShapes';
import { type TrendForm, trendShapes } from './trendShapes';
import type { UsageSeriesList } from './usage-series';
import type { UsageBucket, UsageMetric, UsageView } from './usage-view';

/** What the chart is made of. */
export interface ChartUsage {
	/** The same time in pieces of so many minutes, for a chart finer than its units. */
	readonly finer: (grain: number) => {
		readonly buckets: readonly UsageBucket[];
		readonly series: UsageSeriesList;
	};
	readonly series: UsageSeriesList;
	readonly view: UsageView;
}

interface ChartOptions {
	/** The first minute whose rows are of five minutes. */
	readonly fineFrom: number;
	readonly form: TrendForm;
	readonly metric: UsageMetric;
	/** Whether older records are still being read. */
	readonly partial: boolean;
}

/** Draws how the chosen number went, in the form that is wanted. */
export function chartShapes(
	{ finer, series, view }: ChartUsage,
	{ fineFrom, form, metric, partial }: ChartOptions,
	room: ChartRoom,
): ChartShapes {
	const { buckets, span, unit } = view;
	const { width } = room;
	if (form === 'hairs') {
		const grain = hairGrain(span, width, fineFrom);
		const pieces = finer(grain);
		const { edges, layers, peak } = hairShapes(
			pieces.buckets,
			buckets,
			pieces.series,
			metric,
			grain,
			room,
		);
		// A day stands above its name, and an hour begins there.
		const timed = unit === 'hour' || unit === 'step';
		const centers = buckets.map((_, index) => {
			const [from, to] = [edges[index] ?? 0, edges[index + 1] ?? width];
			return timed ? from : (from + to) / 2;
		});
		return { centers, curve: null, edges, layers, peak };
	}
	const trend = trendShapes(view, series, { form, metric, partial }, room);
	const highest = trend.peak === null ? null : (trend.ys[trend.peak] ?? null);
	return {
		centers: trend.xs,
		curve: form === 'curve' ? { line: trend.line, whole: trend.whole, ys: trend.ys } : null,
		edges: Array.from(
			{ length: buckets.length + 1 },
			(_, index) => (index / buckets.length) * width,
		),
		layers: trend.layers,
		peak:
			trend.peak === null || highest === null
				? null
				: { reach: null, unit: trend.peak, x: trend.xs[trend.peak] ?? 0, y: highest },
	};
}
