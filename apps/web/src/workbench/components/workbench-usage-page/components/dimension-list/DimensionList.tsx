import { useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { ShownUsage } from '../../hooks/useShownUsage';
import { addsUp } from '../../model/usage-series';
import type { UsageDimension, UsageMember, UsageTable } from '../../model/usage-table';
import type { UsageMetric, UsageSplit } from '../../model/usage-view';
import { listTitle, toldApart } from '../../utils/usage-lists';
import { memberRows, speedRows } from '../../utils/usage-rows';
import { UsageList } from '../usage-list/UsageList';

interface DimensionListProps {
	readonly dimension: UsageDimension;
	readonly metric: UsageMetric;
	readonly nameOf: (dimension: UsageDimension, member: UsageMember) => string;
	/** Whether it is one of those that few people look at every day. */
	readonly quiet: boolean;
	readonly shown: ShownUsage;
	readonly table: UsageTable;
	readonly onDivide: (split: UsageSplit) => void;
	readonly onShown?: ((keys: readonly string[]) => void) | undefined;
	readonly onToggle: (dimension: UsageDimension, key: string) => void;
	readonly onWiden: (dimension: UsageDimension) => void;
}

/** What each member of one dimension used, where the page can be narrowed to some of them. */
export function DimensionList({
	dimension,
	metric,
	nameOf,
	onDivide,
	onShown,
	onToggle,
	onWiden,
	quiet,
	shown,
	table,
}: DimensionListProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const apart = React.useMemo(() => toldApart(table, dimension), [dimension, table]);
	const { more, rows } = React.useMemo(() => {
		const all = memberRows(intl, { dimension, metric, nameOf, shown, table });
		const told = { more: all.more, rows: all.rows.filter(({ key }) => apart.has(key)) };
		return dimension === 'speed'
			? { ...told, rows: speedRows(intl, told.rows, metric, shown) }
			: told;
	}, [apart, dimension, intl, metric, nameOf, shown, table]);
	return (
		<UsageList
			more={more}
			painted={shown.series.split === dimension}
			quiet={quiet}
			rows={rows}
			title={intl.formatMessage(listTitle(dimension, metric))}
			onClear={() => onWiden(dimension)}
			onPaint={addsUp(dimension, metric) ? () => onDivide(dimension) : null}
			onPress={({ inner, key }) => {
				if (inner !== true) onToggle(dimension, key);
			}}
			onShown={onShown}
		/>
	);
}
