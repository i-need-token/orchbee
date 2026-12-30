import { type IntlShape, usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import { useElementSize } from '../../hooks/useElementSize';
import { type TrendForm, trendShapes } from '../../model/trendShapes';
import { trendMarks } from '../../model/trendMarks';
import type { UsageSpan } from '../../model/usage-clock';
import { lineHue, type UsageSeriesList } from '../../model/usage-series';
import type { UsageDimension, UsageMember } from '../../model/usage-table';
import {
	metricOf,
	type UsageMetric,
	type UsageSums,
	type UsageUnit,
	type UsageView,
} from '../../model/usage-view';
import { METRIC_MESSAGES } from '../../utils/metric-messages';
import { seriesName } from '../../utils/seriesName';
import { formatBucket, formatSpan, formatTime } from '../../utils/time-format';
import { formatMetric, formatShare } from '../../utils/usage-format';
import { TrendCard, type TrendPart } from './components/trend-card/TrendCard';
import { TrendFigure } from './components/trend-figure/TrendFigure';
import { type Stretch, useHeldStretch } from './hooks/useHeldStretch';
import styles from './TrendChart.module.css';

interface TrendChartProps {
	readonly form: TrendForm;
	/** When the account whose cycle is shown used it up, in minutes on the person's clock. */
	readonly limits: readonly number[];
	readonly metric: UsageMetric;
	readonly nameOf: (dimension: UsageDimension, member: UsageMember) => string;
	/** The minute it is on the person's clock. */
	readonly now: number;
	/** Whether older records are still being read. */
	readonly partial: boolean;
	readonly series: UsageSeriesList;
	readonly view: UsageView;
	/** What a time within the one shown adds up to. */
	readonly sumsOf: (span: UsageSpan) => UsageSums;
	/** Goes back from a time that is none of the usual ones; null where it is one. */
	readonly onLeave: (() => void) | null;
	/** Shows a time of the curve alone. */
	readonly onPick: (span: UsageSpan) => void;
}

/** The room beside the chart for what its lines stand for, and the one below for the times. */
const GUTTER = 48;
const AXIS = 24;
/** With the room above the highest point for its amount. */
const ROOM = { lines: 4, top: 28 } as const;
const LEAST_BETWEEN_MARKS = 58;
/** The room the card takes beside what it tells of. */
const CARD_ROOM = 280;
/** The room beside the peak in which its amount still stands centered above it. */
const PEAK_ROOM = 40;
/** How far above the peak its amount stands: over the dot of a curve, or right on a bar. */
const ABOVE = { bars: 6, curve: 10 } as const;

/** Whether a single one of these is worth a look of its own; of the others only several are. */
function opensAlone(unit: UsageUnit): boolean {
	return unit === 'day' || unit === 'week' || unit === 'month';
}

/**
 * How the chosen number went over the time shown, divided into its parts. The pointer and the arrow
 * keys show all numbers of a point, a press shows its time alone, and a drag a stretch of it.
 */
export function TrendChart({
	form,
	limits,
	metric,
	nameOf,
	now,
	onLeave,
	onPick,
	partial,
	series,
	sumsOf,
	view,
}: TrendChartProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const frame = React.useRef<HTMLDivElement>(null);
	const size = useElementSize(frame);
	const [height, width] = [Math.max(0, size.height - AXIS), Math.max(0, size.width - GUTTER)];
	const { buckets, unit } = view;
	const count = buckets.length;
	const room = React.useMemo(() => ({ ...ROOM, height, width }), [height, width]);
	const shapes = React.useMemo(
		() => trendShapes(view, series, { form, metric, partial }, room),
		[form, metric, partial, room, series, view],
	);
	const marks = React.useMemo(
		() => trendMarks(unit, buckets, shapes.xs, LEAST_BETWEEN_MARKS),
		[buckets, shapes, unit],
	);
	const reached = React.useMemo(
		() =>
			limits.map((minute) => buckets.findIndex(({ from, to }) => minute >= from && minute < to)),
		[buckets, limits],
	);
	const within = React.useMemo(() => reached.filter((index) => index !== -1), [reached]);
	const spanOf = ({ from, to }: Stretch): UsageSpan => ({
		from: buckets[from]?.from ?? view.span.from,
		to: buckets[to]?.to ?? view.span.to,
	});
	const { dragging, handlers, held } = useHeldStretch({
		count,
		onLeave,
		onPick: (stretch) => {
			// The chart of a single point would show the same again.
			if (count > 1 && (stretch.to > stretch.from || opensAlone(unit))) onPick(spanOf(stretch));
		},
		pointAt: (x) => {
			const at =
				form === 'bars' ? Math.floor((x / width) * count) : Math.round((x / width) * (count - 1));
			return Math.min(count - 1, Math.max(0, at));
		},
	});

	const title = intl.formatMessage(usagePageMessages.chart, {
		metric: intl.formatMessage(METRIC_MESSAGES[metric]),
	});
	if (view.total.requests === 0) {
		return (
			<div className={styles['root']} ref={frame}>
				<svg aria-label={title} className={styles['plot']} height='100%' role='img' width='100%'>
					<text className={styles['nothing']} textAnchor='middle' x='50%' y='50%'>
						{intl.formatMessage(usagePageMessages.chartNothing)}
					</text>
				</svg>
			</div>
		);
	}

	const told = held ?? { from: 0, to: count - 1 };
	const point = told.from === told.to ? buckets[told.from] : undefined;
	const name =
		point === undefined
			? formatSpan(intl, spanOf(told), now)
			: formatBucket(intl, unit, point, now);
	const sums = held === null ? view.total : (point?.sums ?? sumsOf(spanOf(told)));
	const amount = metricOf(sums, metric);
	const xOf = (index: number): number => shapes.xs[index] ?? 0;
	const [from, to] = [xOf(told.from) - shapes.reach, xOf(told.to) + shapes.reach];
	const peak = held === null ? shapes.peak : null;
	const peakY = peak === null ? null : (shapes.ys[peak] ?? null);
	const curve = form === 'curve';
	const dotted = peak ?? (held !== null && point !== undefined ? told.from : null);
	const dotY = dotted === null || !curve ? null : (shapes.ys[dotted] ?? null);
	const hue = lineHue(series);
	const before = to + CARD_ROOM > width && from > CARD_ROOM;
	const limit = limits
		.filter((_, index) => {
			const at = reached[index] ?? -1;
			return at >= told.from && at <= told.to;
		})
		.at(-1);
	return (
		<div className={styles['root']} ref={frame}>
			<svg
				aria-label={title}
				aria-valuemax={count - 1}
				aria-valuemin={0}
				aria-valuenow={told.to}
				aria-valuetext={`${name}: ${amount === null ? '–' : formatMetric(intl, metric, amount)}`}
				className={styles['plot']}
				height={size.height}
				role='slider'
				tabIndex={0}
				width={size.width}
				onBlur={handlers.onBlur}
				onKeyDown={handlers.onKeyDown}
				onPointerCancel={handlers.onPointerCancel}
				onPointerDown={handlers.onPointerDown}
				onPointerLeave={handlers.onPointerLeave}
				onPointerMove={handlers.onPointerMove}
				onPointerUp={handlers.onPointerUp}
			>
				{held === null ? null : (
					<>
						<rect className={styles['stretch']} height={height} width={to - from} x={from} />
						<path
							className={styles['pointer']}
							d={point === undefined || !curve ? '' : `M${from} 0V${height}`}
						/>
					</>
				)}
				{width === 0 ? null : (
					<TrendFigure
						hue={hue}
						limits={within}
						marks={marks}
						metric={metric}
						room={room}
						shapes={shapes}
					/>
				)}
				{dotted === null || dotY === null ? null : (
					<circle
						className={styles['dot']}
						cx={xOf(dotted)}
						cy={dotY}
						data-hue={hue}
						r={peak === null ? 4.5 : 3.5}
					/>
				)}
				{peak === null || peakY === null ? null : (
					<text
						className={styles['peak']}
						textAnchor={anchorAt(xOf(peak), width)}
						x={xOf(peak)}
						y={peakY - ABOVE[form]}
					>
						{formatMetric(intl, metric, metricOf(buckets[peak]?.sums ?? sums, metric) ?? 0)}
					</text>
				)}
			</svg>
			{held === null || width === 0 ? null : (
				<TrendCard
					at={before ? from : to}
					hint={hintOf(intl, { alone: point !== undefined, count, dragging, unit })}
					metric={metric}
					name={name}
					note={
						limit === undefined
							? null
							: intl.formatMessage(usagePageMessages.chartLimitAt, {
									time: formatTime(intl, limit),
								})
					}
					parts={point === undefined ? [] : partsAt(intl, series, metric, told.from, nameOf)}
					side={before ? 'before' : 'after'}
					sums={sums}
				/>
			)}
		</div>
	);
}

function anchorAt(x: number, width: number): 'end' | 'middle' | 'start' {
	if (x < PEAK_ROOM) return 'start';
	return x > width - PEAK_ROOM ? 'end' : 'middle';
}

/** What a press at the point, or letting go of the stretch, does; null where that is nothing. */
function hintOf(
	intl: IntlShape,
	{
		alone,
		count,
		dragging,
		unit,
	}: {
		readonly alone: boolean;
		readonly count: number;
		readonly dragging: boolean;
		readonly unit: UsageUnit;
	},
): string | null {
	if (count < 2) return null;
	if (!alone) return dragging ? intl.formatMessage(usagePageMessages.cardPickStretch) : null;
	if (!opensAlone(unit)) return null;
	return intl.formatMessage(
		unit === 'day' ? usagePageMessages.cardPickDay : usagePageMessages.cardPickSpan,
	);
}

/** What the parts of the chart come to at one point of it, where there is more than one. */
function partsAt(
	intl: IntlShape,
	list: UsageSeriesList,
	metric: UsageMetric,
	index: number,
	nameOf: TrendChartProps['nameOf'],
): readonly TrendPart[] {
	const present = list.series
		.map((entry) => ({ amount: entry.amounts[index] ?? 0, entry }))
		.filter(({ amount }) => amount > 0);
	if (list.series.length < 2) return [];
	const most = present.reduce((largest, { amount }) => Math.max(largest, amount), 0);
	const all = present.reduce((sum, { amount }) => sum + amount, 0);
	return present.map(({ amount, entry }) => ({
		amount: formatMetric(intl, metric, amount, most),
		color: entry.color,
		name: seriesName(intl, list, entry, nameOf),
		share: formatShare(intl, amount / all),
	}));
}
