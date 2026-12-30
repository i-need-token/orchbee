import { usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { TrendRoom, TrendShapes } from '../../../../model/trendShapes';
import type { TrendMark } from '../../../../model/trendMarks';
import type { UsageHue } from '../../../../model/usage-colors';
import type { UsageMetric } from '../../../../model/usage-view';
import { formatMark } from '../../../../utils/time-format';
import { formatTick } from '../../../../utils/usage-format';
import styles from './TrendFigure.module.css';

interface TrendFigureProps {
	/** What the curve is drawn in; an ink where that is no part's color. */
	readonly hue: UsageHue | undefined;
	/** Where an allowance was used up. */
	readonly limits: readonly number[];
	readonly marks: readonly TrendMark[];
	readonly metric: UsageMetric;
	readonly room: TrendRoom;
	readonly shapes: TrendShapes;
}

/** From this far apart on, every point has a dot. */
const DOTTED = 56;
/** What a line may reach beyond its last point. */
const LINE_ROOM = 2;
/** The room beside a mark in which it still stands centered below its point. */
const MARK_ROOM = 20;

/** The chart itself: its grid, its parts and its line, which no pointer changes. */
export const TrendFigure = React.memo(function TrendFigure({
	hue,
	limits,
	marks,
	metric,
	room: { height, top, width },
	shapes,
}: TrendFigureProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const id = React.useId();
	const { layers, reach, whole, xs, ys } = shapes;
	const curve = reach === 0;
	const dotted = curve && (xs.length < 3 || width / (xs.length - 1) >= DOTTED);
	const line = (part: 'cut' | 'whole'): React.ReactNode => (
		<path
			className={styles['line']}
			clipPath={`url(#${id}${part})`}
			d={shapes.line}
			data-cut={part === 'cut' ? '' : undefined}
			data-hue={hue}
		/>
	);
	const clip = (from: number, to: number): React.ReactNode => (
		<rect height={height + 2 * LINE_ROOM} width={Math.max(0, to - from)} x={from} y={-LINE_ROOM} />
	);
	return (
		<>
			<defs>
				<clipPath id={`${id}whole`}>
					{clip(
						whole.from === 0 ? -LINE_ROOM : whole.from,
						whole.to === width ? width + LINE_ROOM : whole.to,
					)}
				</clipPath>
				<clipPath id={`${id}cut`}>
					{clip(-LINE_ROOM, whole.from)}
					{clip(whole.to, width + LINE_ROOM)}
				</clipPath>
			</defs>
			{shapes.ticks.map(({ amount, y }) => (
				<React.Fragment key={amount}>
					<path className={styles['grid']} d={`M0 ${Math.round(y) + 0.5}H${width}`} />
					<text className={styles['mark']} x={width + 12} y={y + 4}>
						{formatTick(intl, metric, amount)}
					</text>
				</React.Fragment>
			))}
			{layers.map(({ color, path }) => (
				<path
					key={color.part}
					className={styles['layer']}
					d={path}
					data-curve={curve ? '' : undefined}
					data-hue={color.hue}
					data-layer=''
					data-part={color.part}
					data-step={color.step}
				/>
			))}
			<path className={styles['ground']} d={`M0 ${height + 0.5}H${width}`} />
			{limits.map((index) => {
				const x = xs[index] ?? 0;
				const ends = x > width / 2;
				return (
					<React.Fragment key={index}>
						<path className={styles['limit']} d={`M${x} ${top / 2}V${height}`} />
						<text
							className={styles['limitName']}
							textAnchor={ends ? 'end' : 'start'}
							x={x + (ends ? -8 : 8)}
							y={top}
						>
							{intl.formatMessage(usagePageMessages.chartLimit)}
						</text>
					</React.Fragment>
				);
			})}
			{line('whole')}
			{whole.from > 0 || whole.to < width ? line('cut') : null}
			{dotted
				? ys.map((y, index) =>
						y === null ? null : (
							<circle
								key={xs[index]}
								className={styles['dot']}
								cx={xs[index]}
								cy={y}
								data-hue={hue}
								r={3.5}
							/>
						),
					)
				: null}
			{marks.map((mark) => {
				const x = xs[mark.index] ?? 0;
				let anchor: 'end' | 'middle' | 'start' = 'middle';
				if (x < MARK_ROOM) anchor = 'start';
				else if (x > width - MARK_ROOM) anchor = 'end';
				return (
					<text
						key={mark.index}
						className={styles['mark']}
						textAnchor={anchor}
						x={x}
						y={height + 18}
					>
						{formatMark(intl, mark)}
					</text>
				);
			})}
		</>
	);
});
