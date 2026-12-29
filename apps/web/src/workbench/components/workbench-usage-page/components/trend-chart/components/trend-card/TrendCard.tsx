import { useOrchbeeIntl } from '@orchbee/i18n';
import type * as React from 'react';

import type { UsageColor } from '../../../../model/usage-series';
import {
	metricOf,
	USAGE_METRICS,
	type UsageMetric,
	type UsageSums,
} from '../../../../model/usage-view';
import { METRIC_MESSAGES } from '../../../../utils/metric-messages';
import { formatMetric } from '../../../../utils/usage-format';
import styles from './TrendCard.module.css';

/** What one part of the curve comes to in the time the card tells of. */
export interface TrendPart {
	readonly amount: string;
	readonly color: UsageColor;
	readonly name: string;
	/** How much of the whole it is. */
	readonly share: string;
}

interface TrendCardProps {
	/** Where on the curve the card points at, in pixels from its start, and on which side it stands. */
	readonly at: number;
	readonly side: 'after' | 'before';
	/** What a press does there; null where it does nothing. */
	readonly hint: string | null;
	readonly metric: UsageMetric;
	/** The time it tells of, written out. */
	readonly name: string;
	/** What happened in it. */
	readonly note: string | null;
	readonly parts: readonly TrendPart[];
	readonly sums: UsageSums;
}

/** All numbers of one point of the curve, or of a stretch of it, beside the pointer. */
export function TrendCard({
	at,
	hint,
	metric,
	name,
	note,
	parts,
	side,
	sums,
}: TrendCardProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div
			className={styles['root']}
			data-side={side}
			style={{ '--ob-comp-usage-card-inline-start': `${at}px` }}
		>
			<p className={styles['name']}>{name}</p>
			<dl className={styles['numbers']}>
				{USAGE_METRICS.map((shown) => {
					const amount = metricOf(sums, shown);
					return (
						<div
							key={shown}
							className={styles['number']}
							data-shown={shown === metric ? '' : undefined}
						>
							<dt>{intl.formatMessage(METRIC_MESSAGES[shown])}</dt>
							<dd>{amount === null ? '–' : formatMetric(intl, shown, amount)}</dd>
						</div>
					);
				})}
			</dl>
			{parts.length === 0 ? null : (
				<dl className={styles['parts']}>
					{parts.map((part) => (
						<div key={`${part.color} ${part.name}`} className={styles['row']}>
							<dt className={styles['part']}>
								<svg aria-hidden='true' className={styles['swatch']} data-part={part.color}>
									<rect height='100%' rx={2} width='100%' />
								</svg>
								{part.name}
							</dt>
							<dd className={styles['share']}>{part.share}</dd>
							<dd className={styles['amount']}>{part.amount}</dd>
						</div>
					))}
				</dl>
			)}
			{note === null ? null : <p className={styles['note']}>{note}</p>}
			{hint === null ? null : <p className={styles['hint']}>{hint}</p>}
		</div>
	);
}
