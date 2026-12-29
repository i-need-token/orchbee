import { useOrchbeeIntl } from '@orchbee/i18n';
import type * as React from 'react';

import type { UsageChartLook } from '../../../../types/workbench-usage-page';
import type { UsageSeriesList } from '../../model/usage-series';
import type { UsageDimension, UsageMember } from '../../model/usage-table';
import { seriesName } from '../../utils/seriesName';
import { formatShare } from '../../utils/usage-format';
import { ChartFormSwitch } from '../chart-form-switch/ChartFormSwitch';
import styles from './ChartHead.module.css';

interface ChartHeadProps extends UsageChartLook {
	readonly nameOf: (dimension: UsageDimension, member: UsageMember) => string;
	readonly series: UsageSeriesList;
}

/** What the colors of the chart stand for and how much of the whole each is, and how it looks. */
export function ChartHead({ chart, nameOf, onChart, series }: ChartHeadProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const parts = series.series;
	const all = parts.reduce((sum, { amount }) => sum + amount, 0);
	return (
		<div className={styles['root']}>
			<ul className={styles['parts']}>
				{parts.length < 2
					? null
					: parts.map((entry) => {
							const name = seriesName(intl, series, entry, nameOf);
							return (
								<li
									key={`${entry.color} ${name}`}
									className={styles['part']}
									data-lights={entry.color}
								>
									<svg aria-hidden='true' className={styles['swatch']} data-part={entry.color}>
										<rect height='100%' rx={2} width='100%' />
									</svg>
									<span className={styles['name']}>{name}</span>
									<span className={styles['share']}>{formatShare(intl, entry.amount / all)}</span>
								</li>
							);
						})}
			</ul>
			<ChartFormSwitch chart={chart} onChart={onChart} />
		</div>
	);
}
