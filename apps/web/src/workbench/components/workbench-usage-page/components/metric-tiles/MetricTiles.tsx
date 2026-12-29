import { type IntlShape, usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type * as React from 'react';

import type { UsageSpan } from '../../model/usage-clock';
import {
	metricOf,
	USAGE_METRICS,
	type UsageMetric,
	type UsageSums,
	type UsageTotal,
} from '../../model/usage-view';
import { METRIC_MESSAGES } from '../../utils/metric-messages';
import {
	amountParts,
	formatAverage,
	formatChange,
	formatMetric,
	formatTokens,
} from '../../utils/usage-format';
import styles from './MetricTiles.module.css';

interface MetricTilesProps {
	/** What the time before comes to; null where there is none to compare with. */
	readonly before: UsageSums | null;
	readonly metric: UsageMetric;
	/** Whether older records are still being read, until when an average says nothing. */
	readonly partial: boolean;
	readonly span: UsageSpan;
	readonly total: UsageTotal;
	readonly onChoose: (metric: UsageMetric) => void;
}

/** Stands for the rate of nothing. */
const NO_AMOUNT = '–';

/** The five numbers people look for. The one pressed is what the chart and the lists below show. */
export function MetricTiles({
	before,
	metric,
	onChoose,
	partial,
	span,
	total,
}: MetricTilesProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div className={styles['root']} data-compared={before === null ? undefined : ''}>
			{USAGE_METRICS.map((shown) => {
				const amount = metricOf(total, shown);
				const { digits, unit } = amountParts(formatMetric(intl, shown, amount ?? 0));
				const change =
					before === null ? null : formatChange(intl, shown, amount, metricOf(before, shown));
				return (
					<button
						key={shown}
						aria-pressed={shown === metric}
						className={styles['tile']}
						type='button'
						onClick={() => onChoose(shown)}
					>
						<span className={styles['name']}>{intl.formatMessage(METRIC_MESSAGES[shown])}</span>
						<span className={styles['change']}>{change}</span>
						<span className={styles['amount']}>
							{amount === null ? NO_AMOUNT : digits}
							{amount === null || unit === '' ? null : (
								<span className={styles['unit']}>{unit}</span>
							)}
							{atLeast(total, shown) ? '+' : null}
						</span>
						<span className={styles['about']}>{aboutOf(intl, shown, total, span, partial)}</span>
					</button>
				);
			})}
		</div>
	);
}

/** Whether there was more than `metric` comes to: some of it has no known price, or no name. */
function atLeast({ folded, unpriced }: UsageTotal, metric: UsageMetric): boolean {
	return (metric === 'cost' && unpriced > 0) || (metric === 'conversations' && folded);
}

/** What helps to judge a number: its average, or what it is made of. */
function aboutOf(
	intl: IntlShape,
	metric: UsageMetric,
	total: UsageTotal,
	span: UsageSpan,
	partial: boolean,
): string {
	if (total.requests === 0) return '';
	switch (metric) {
		case 'cache-rate':
			return intl.formatMessage(usagePageMessages.metricCached, {
				amount: formatTokens(intl, total.cached),
			});
		case 'conversations':
			return intl.formatMessage(usagePageMessages.metricEach, {
				amount: formatTokens(intl, total.tokens / total.conversations),
			});
		case 'cost':
		case 'requests':
		case 'tokens':
			return partial ? '' : formatAverage(intl, metric, total[metric], span);
	}
}
