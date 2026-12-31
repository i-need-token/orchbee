import { usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type * as React from 'react';

import { MarkTip } from '../../../mark-tip/MarkTip';
import type { ShownUsage } from '../../hooks/useShownUsage';
import { type Stretch, useHeldStretch } from '../../hooks/useHeldStretch';
import type { TrendForm } from '../../model/trendShapes';
import type { UsageSpan } from '../../model/usage-clock';
import type { UsageMoment } from '../../model/usage-range';
import {
	metricOf,
	USAGE_METRICS,
	type UsageMetric,
	type UsageSums,
	type UsageUnit,
} from '../../model/usage-view';
import { METRIC_MESSAGES } from '../../utils/metric-messages';
import { formatBucket, formatTitle } from '../../utils/time-format';
import { amountParts, formatChange, formatMetric, formatShare } from '../../utils/usage-format';
import type { UsageNotes } from '../../utils/usageNotes';
import { UsageChart } from '../usage-chart/UsageChart';
import styles from './UsageFigure.module.css';

interface UsageFigureProps {
	readonly form: TrendForm;
	/** When the account whose cycle is shown used it up, in minutes on the person's clock. */
	readonly limits: readonly number[];
	readonly metric: UsageMetric;
	readonly moment: UsageMoment;
	readonly notes: UsageNotes;
	/** Whether older records are still being read. */
	readonly partial: boolean;
	/** What the prices are. */
	readonly priced: string;
	readonly shown: ShownUsage;
	/** From when to when the numbers go, with what changes that. */
	readonly timeLine: React.ReactNode;
	/** What a time within the one shown adds up to. */
	readonly sumsOf: (span: UsageSpan) => UsageSums;
	readonly onChoose: (metric: UsageMetric) => void;
	/** Goes back from a time that is none of the usual ones; null where it is one. */
	readonly onLeave: (() => void) | null;
	/** Shows a time of the chart alone. */
	readonly onPick: (span: UsageSpan) => void;
}

/** Stands for the rate of nothing. */
const NO_AMOUNT = '–';

/** Whether a single one of these is worth a look of its own; of the others only several are. */
function opensAlone(unit: UsageUnit): boolean {
	return unit === 'day' || unit === 'week' || unit === 'month';
}

/** Whether there was more than `metric` comes to: some of it has no known price, or no name. */
function atLeast({ folded, unpriced }: UsageSums, metric: UsageMetric): boolean {
	return (metric === 'cost' && unpriced > 0) || (metric === 'conversations' && folded);
}

/**
 * One large number with the four others beside it, and how it went. While the pointer or the keys are
 * at a day of the chart, all of them are that day's.
 */
export function UsageFigure({
	form,
	limits,
	metric,
	moment: { fineFrom, now },
	notes,
	onChoose,
	onLeave,
	onPick,
	partial,
	priced,
	shown: { before, finer, series, view },
	sumsOf,
	timeLine,
}: UsageFigureProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { buckets, span, total, unit } = view;
	const count = buckets.length;
	const spanOf = ({ from, to }: Stretch): UsageSpan => ({
		from: buckets[from]?.from ?? span.from,
		to: buckets[to]?.to ?? span.to,
	});
	const { handlers, held } = useHeldStretch({
		count,
		onLeave,
		onPick: (stretch) => {
			// The chart of a single point would show the same again.
			if (count > 1 && (stretch.to > stretch.from || opensAlone(unit))) onPick(spanOf(stretch));
		},
		pointAt: (share) => {
			const at = form === 'curve' ? Math.round(share * (count - 1)) : Math.floor(share * count);
			return Math.min(count - 1, Math.max(0, at));
		},
	});
	const point = held === null || held.from !== held.to ? undefined : buckets[held.from];
	const sums = held === null ? total : (point?.sums ?? sumsOf(spanOf(held)));
	const amount = metricOf(sums, metric);
	const { digits, unit: word } = amountParts(formatMetric(intl, metric, amount ?? 0));
	const heldTime = (stretch: Stretch): string =>
		point === undefined
			? formatTitle(intl, spanOf(stretch), now)
			: formatBucket(intl, unit, point, now);
	const time = held === null ? null : heldTime(held);
	const all = metricOf(total, metric);
	// Days have conversations in common, and a rate has no share.
	const parted = metric !== 'cache-rate' && metric !== 'conversations';
	const share =
		held !== null && parted && amount !== null && all !== null && all > 0
			? intl.formatMessage(usagePageMessages.metricShare, {
					share: formatShare(intl, amount / all),
				})
			: null;
	const change =
		held !== null || before === null
			? null
			: formatChange(intl, metric, amount, metricOf(before.sums, metric));
	const name = intl.formatMessage(METRIC_MESSAGES[metric]);
	const written = amount === null ? NO_AMOUNT : formatMetric(intl, metric, amount);
	return (
		<section className={styles['root']}>
			<header className={styles['head']}>
				<div className={styles['main']}>
					<div className={styles['when']}>
						<div className={styles['line']} data-away={time === null ? undefined : ''}>
							{timeLine}
						</div>
						{time === null ? null : <p className={styles['time']}>{time}</p>}
					</div>
					<p className={styles['figure']}>
						<MarkTip
							mark={<span className={styles['amount']} />}
							tip={metric === 'cost' ? notes.unpriced : null}
						>
							{amount === null ? NO_AMOUNT : digits}
							{amount === null || word === '' ? null : (
								<span className={styles['unit']}>{word}</span>
							)}
							{atLeast(sums, metric) ? <span className={styles['unit']}>+</span> : null}
						</MarkTip>
						<span className={styles['name']}>{name}</span>
						<MarkTip
							mark={<span className={styles['name']} />}
							tip={change === null ? null : notes.compared}
						>
							{share ?? change}
						</MarkTip>
					</p>
				</div>
				<ul className={styles['facts']}>
					{USAGE_METRICS.filter((other) => other !== metric).map((other) => {
						const value = metricOf(sums, other);
						return (
							<li key={other}>
								<button className={styles['fact']} type='button' onClick={() => onChoose(other)}>
									<MarkTip mark={<span />} tip={other === 'cost' ? priced : null}>
										{intl.formatMessage(METRIC_MESSAGES[other])}
									</MarkTip>
									<span className={styles['factAmount']}>
										{value === null ? NO_AMOUNT : formatMetric(intl, other, value)}
										{atLeast(sums, other) ? '+' : null}
									</span>
								</button>
							</li>
						);
					})}
				</ul>
			</header>
			<UsageChart
				fineFrom={fineFrom}
				finer={finer}
				form={form}
				handlers={handlers}
				held={held}
				limits={limits}
				metric={metric}
				partial={partial}
				said={`${time ?? formatTitle(intl, span, now)}: ${written}`}
				series={series}
				view={view}
			/>
		</section>
	);
}
