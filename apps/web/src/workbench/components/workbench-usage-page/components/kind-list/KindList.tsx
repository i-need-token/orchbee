import { usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type * as React from 'react';

import type { ShownUsage } from '../../hooks/useShownUsage';
import { addsUp } from '../../model/usage-series';
import type { UsageMetric, UsageSplit } from '../../model/usage-view';
import { formatCost } from '../../utils/usage-format';
import { kindRows } from '../../utils/usage-rows';
import { UsageList } from '../usage-list/UsageList';

interface KindListProps {
	readonly metric: UsageMetric;
	readonly shown: ShownUsage;
	readonly onDivide: (split: UsageSplit) => void;
}

/** What the tokens were, or what the money went to, and what the cache saved of it. */
export function KindList({ metric, onDivide, shown }: KindListProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const rows = kindRows(intl, metric, shown);
	if (rows.length === 0) return null;
	const { cost, saved } = shown.view.total;
	const about = (metric === 'cost' || metric === 'cache-rate') && saved > 0;
	return (
		<UsageList
			note={
				about
					? intl.formatMessage(usagePageMessages.listSaved, {
							cost: formatCost(intl, cost),
							without: formatCost(intl, cost + saved),
						})
					: null
			}
			painted={shown.series.split === 'kind'}
			rows={rows}
			title={intl.formatMessage(
				metric === 'cost' ? usagePageMessages.listCostKinds : usagePageMessages.listKinds,
			)}
			onPaint={addsUp('kind', metric) ? () => onDivide('kind') : null}
			onPress={null}
		/>
	);
}
