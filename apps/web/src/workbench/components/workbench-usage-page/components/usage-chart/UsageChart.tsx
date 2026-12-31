import { usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import { useElementSize } from '../../hooks/useElementSize';
import type { FigureHandlers, Stretch } from '../../hooks/useHeldStretch';
import { chartShapes, type ChartUsage } from '../../model/chartShapes';
import { trendMarks } from '../../model/trendMarks';
import type { TrendForm } from '../../model/trendShapes';
import { lineHue } from '../../model/usage-series';
import { metricOf, type UsageMetric } from '../../model/usage-view';
import { METRIC_MESSAGES } from '../../utils/metric-messages';
import { formatMarks } from '../../utils/time-format';
import { formatMetric } from '../../utils/usage-format';
import { ChartParts } from './components/chart-parts/ChartParts';
import styles from './UsageChart.module.css';

interface UsageChartProps extends ChartUsage {
	/** The first minute whose rows are of five minutes. */
	readonly fineFrom: number;
	readonly form: TrendForm;
	readonly handlers: FigureHandlers;
	/** The units that the pointer or the keys are at; null while they are at none. */
	readonly held: Stretch | null;
	/** When the account whose cycle is shown used it up, in minutes on the person's clock. */
	readonly limits: readonly number[];
	readonly metric: UsageMetric;
	/** Whether older records are still being read. */
	readonly partial: boolean;
	/** What is held, or all, in words. */
	readonly said: string;
}

/** The room below the chart for the times. */
const AXIS = 28;
/** The room above it for the amount of the highest point. */
const TOP = 24;
const LEAST_BETWEEN_MARKS = 58;
/** How far above the peak its amount stands: over the dot of a curve, or right on a bar. */
const ABOVE = { bars: 7, curve: 11, hairs: 9 } as const;
/** The room beside a word in which it still stands centered at its point. */
const WORD_ROOM = 24;

function anchorAt(x: number, width: number): 'end' | 'middle' | 'start' {
	if (x < WORD_ROOM) return 'start';
	return x > width - WORD_ROOM ? 'end' : 'middle';
}

/**
 * How the chosen number went over the time shown, divided into its parts: thin lines, bars or a
 * curve. It has no scale beside it, since whatever is pointed at is told by the large number above.
 */
export function UsageChart({
	finer,
	fineFrom,
	form,
	handlers,
	held,
	limits,
	metric,
	partial,
	said,
	series,
	view,
}: UsageChartProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const id = React.useId();
	const frame = React.useRef<HTMLDivElement>(null);
	const size = useElementSize(frame);
	const [height, width] = [Math.max(0, size.height - AXIS), size.width];
	const { buckets, span, unit } = view;
	const count = buckets.length;
	const ratio = window.devicePixelRatio;
	const { centers, curve, edges, layers, peak } = React.useMemo(
		() =>
			chartShapes(
				{ finer, series, view },
				{ fineFrom, form, metric, partial },
				{ height, ratio, top: TOP, width },
			),
		[fineFrom, finer, form, height, metric, partial, ratio, series, view, width],
	);
	const marks = React.useMemo(
		() =>
			formatMarks(intl, trendMarks(unit, buckets, centers, { least: LEAST_BETWEEN_MARKS, width })),
		[buckets, centers, intl, unit, width],
	);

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

	const hue = lineHue(series);
	const from = held === null ? 0 : (edges[held.from] ?? 0);
	const to = held === null ? 0 : (edges[held.to + 1] ?? width);
	const top = held === null ? peak : null;
	// The dot of a curve goes to what is pointed at.
	const at = held !== null && held.from === held.to ? held.from : (top?.unit ?? null);
	const dot = curve === null || at === null ? null : (curve.ys[at] ?? null);
	const spent = limits.flatMap((minute) => {
		const share = (minute - span.from) / (span.to - span.from);
		return share < 0 || share > 1 ? [] : [share * width];
	});
	return (
		<div className={styles['root']} ref={frame}>
			<svg
				aria-label={title}
				aria-valuemax={count - 1}
				aria-valuemin={0}
				aria-valuenow={held?.to ?? count - 1}
				aria-valuetext={said}
				className={styles['plot']}
				height={size.height}
				role='slider'
				tabIndex={0}
				width={width}
				onBlur={handlers.onBlur}
				onKeyDown={handlers.onKeyDown}
				onPointerCancel={handlers.onPointerCancel}
				onPointerDown={handlers.onPointerDown}
				onPointerLeave={handlers.onPointerLeave}
				onPointerMove={handlers.onPointerMove}
				onPointerUp={handlers.onPointerUp}
			>
				<g className={styles['parts']} data-aside={held === null ? undefined : ''}>
					<ChartParts areas={curve !== null} parts={layers} />
				</g>
				{held === null ? null : (
					<g clipPath={`url(#${id})`}>
						<clipPath id={id}>
							<rect height={height + 1} width={Math.max(0, to - from)} x={from} />
						</clipPath>
						<ChartParts areas={curve !== null} parts={layers} />
					</g>
				)}
				{curve === null ? null : <path className={styles['line']} d={curve.line} data-hue={hue} />}
				<path className={styles['ground']} d={`M0 ${height + 0.5}H${width}`} />
				{spent.map((x) => (
					<React.Fragment key={x}>
						<path className={styles['spent']} d={`M${Math.round(x) + 0.5} 0V${height}`} />
						<text
							className={styles['spentName']}
							textAnchor={x > width / 2 ? 'end' : 'start'}
							x={x + (x > width / 2 ? -6 : 6)}
							y={12}
						>
							{intl.formatMessage(usagePageMessages.chartLimit)}
						</text>
					</React.Fragment>
				))}
				{at === null || dot === null ? null : (
					<circle className={styles['dot']} cx={centers[at] ?? 0} cy={dot} data-hue={hue} r={4} />
				)}
				{top === null ? null : (
					<>
						{top.reach === null ? null : (
							<path
								className={styles['reach']}
								d={`M${top.reach.from} ${Math.round(top.y) - 4.5}H${top.reach.to}`}
							/>
						)}
						<text
							className={styles['peak']}
							textAnchor={anchorAt(top.x, width)}
							x={top.x}
							y={top.y - ABOVE[form]}
						>
							{formatMetric(
								intl,
								metric,
								metricOf(buckets[top.unit]?.sums ?? view.total, metric) ?? 0,
							)}
						</text>
					</>
				)}
				{marks.map(({ index, words }) => {
					const x = centers[index] ?? 0;
					return (
						<text
							key={index}
							className={styles['mark']}
							textAnchor={anchorAt(x, width)}
							x={x}
							y={height + 20}
						>
							{words}
						</text>
					);
				})}
			</svg>
		</div>
	);
}
