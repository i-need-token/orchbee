import { usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { ShownUsage } from '../../hooks/useShownUsage';
import { REST_COLOR } from '../../model/usage-colors';
import type { UsageDimension, UsageMember, UsageTable } from '../../model/usage-table';
import {
	metricOf,
	ownsConversations,
	type UsageMetric,
	type UsageSplit,
} from '../../model/usage-view';
import { formatMetric, formatShare } from '../../utils/usage-format';
import { listTitle, toldApart } from '../../utils/usage-lists';
import { kindRows, memberRows, speedRows, type UsageListRow } from '../../utils/usage-rows';
import { CutName } from '../cut-name/CutName';
import { PartSwatch } from '../part-swatch/PartSwatch';
import styles from './UsageBreakdown.module.css';

interface UsageBreakdownProps {
	readonly metric: UsageMetric;
	readonly nameOf: (dimension: UsageDimension, member: UsageMember) => string;
	/** Whether the names of the lists that few people need are shown too. */
	readonly open: boolean;
	readonly shown: ShownUsage;
	/** What the list and the chart are divided by. */
	readonly split: UsageSplit;
	/** What they can be divided by and say something then. */
	readonly splits: readonly UsageSplit[];
	readonly table: UsageTable;
	readonly onDivide: (split: UsageSplit) => void;
	readonly onOpen: (open: boolean) => void;
	/** Told which rows are drawn, for what is only read for those. */
	readonly onShown: (split: UsageSplit, keys: readonly string[]) => void;
	readonly onToggle: (dimension: UsageDimension, key: string) => void;
}

/** So many rows are named: as many as the chart has colors for. */
const FIRST_ROWS = 5;
/** So many names of lists stand in sight. */
const FIRST_SPLITS = 4;

/**
 * Where the number comes from: one list, whose names stand for the colors of the chart above it. A
 * press on another heading divides both anew, and one on a row counts that alone.
 */
export function UsageBreakdown({
	metric,
	nameOf,
	onDivide,
	onOpen,
	onShown,
	onToggle,
	open,
	shown,
	split,
	splits,
	table,
}: UsageBreakdownProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const [whole, setWhole] = React.useState<UsageSplit | null>(null);
	const { more, rows } = React.useMemo(() => {
		if (split === 'kind') return { more: 0, rows: kindRows(intl, metric, shown) };
		const apart = toldApart(table, split);
		const told = memberRows(intl, { dimension: split, metric, nameOf, shown, table });
		const some = told.rows.filter(({ key }) => apart.has(key));
		return {
			more: told.more,
			rows: split === 'speed' ? speedRows(intl, some, metric, shown) : some,
		};
	}, [intl, metric, nameOf, shown, split, table]);
	const foldable = rows.length + more > FIRST_ROWS + 1;
	const all = !foldable || whole === split;
	const drawn = all
		? rows
		: rows.filter(({ chosen }, index) => index < FIRST_ROWS || chosen === true);
	const narrowed = rows.some(({ chosen }) => chosen === true);
	const keys = drawn.map(({ key }) => key).join('\n');
	React.useEffect(() => {
		onShown(split, keys === '' ? [] : keys.split('\n'));
	}, [keys, onShown, split]);
	const colored = shown.series.split === split && shown.series.series.length > 0;
	const swatch = ({ color }: UsageListRow): React.ReactNode =>
		colored ? <PartSwatch color={color ?? REST_COLOR} /> : null;
	const headings = splits.filter((each, place) => open || place < FIRST_SPLITS || each === split);
	const rest = all
		? null
		: restOf(intl, metric, shown, split, new Set(drawn.map(({ key }) => key)));
	return (
		<section className={styles['root']}>
			<div className={styles['headings']} role='tablist'>
				{headings.map((each) => (
					<button
						key={each}
						aria-selected={each === split}
						className={styles['heading']}
						role='tab'
						type='button'
						onClick={() => onDivide(each)}
					>
						{intl.formatMessage(listTitle(each, metric))}
					</button>
				))}
				{splits.length <= FIRST_SPLITS || open ? null : (
					<button
						aria-label={intl.formatMessage(usagePageMessages.listOther)}
						className={styles['heading']}
						type='button'
						onClick={() => onOpen(true)}
					>
						…
					</button>
				)}
			</div>
			<ul className={styles['rows']} data-colored={colored ? '' : undefined}>
				{drawn.map((row) => {
					const said = (
						<>
							{swatch(row)}
							<span className={styles['name']}>
								<CutName text={row.name} />
								{row.detail === undefined ? null : (
									<span className={styles['detail']}>{row.detail}</span>
								)}
							</span>
							<span className={styles['share']}>{row.share}</span>
							<span className={styles['amount']}>{row.amount}</span>
						</>
					);
					const lights = colored ? (row.color?.part ?? 'rest') : undefined;
					return (
						<li key={row.key} data-inner={row.inner ? '' : undefined} data-lights={lights}>
							{split === 'kind' || row.inner === true ? (
								<span className={styles['row']}>{said}</span>
							) : (
								<button
									aria-pressed={row.chosen === true}
									className={styles['row']}
									data-aside={narrowed && row.chosen !== true ? '' : undefined}
									type='button'
									onClick={() => onToggle(split, row.key)}
								>
									{said}
								</button>
							)}
						</li>
					);
				})}
				{foldable ? (
					<li data-lights={colored && !all ? 'rest' : undefined}>
						<button
							aria-expanded={all}
							className={styles['row']}
							data-rest=''
							type='button'
							onClick={() => setWhole(all ? null : split)}
						>
							{colored && !all ? <PartSwatch color={REST_COLOR} /> : null}
							<span className={styles['name']}>
								{all
									? intl.formatMessage(usagePageMessages.listFewer)
									: intl.formatMessage(usagePageMessages.listOthers, {
											count: rows.length + more - drawn.length,
										})}
							</span>
							<span className={styles['share']}>{rest?.share}</span>
							<span className={styles['amount']}>{rest?.amount}</span>
						</button>
					</li>
				) : null}
			</ul>
		</section>
	);
}

/** What the members that are not named come to together; null where that would say nothing. */
function restOf(
	intl: ReturnType<typeof useOrchbeeIntl>,
	metric: UsageMetric,
	{ view: { shares } }: ShownUsage,
	split: UsageSplit,
	named: ReadonlySet<string>,
): { readonly amount: string; readonly share: string } | null {
	if (split === 'kind' || metric === 'cache-rate') return null;
	if (metric === 'conversations' && !ownsConversations(split)) return null;
	const amounts = shares[split].map(({ member, sums }) => ({
		amount: metricOf(sums, metric) ?? 0,
		named: named.has(member.key),
	}));
	const sum = (some: typeof amounts): number => some.reduce((so, { amount }) => so + amount, 0);
	const [all, most] = [sum(amounts), Math.max(0, ...amounts.map(({ amount }) => amount))];
	const rest = sum(amounts.filter((each) => !each.named));
	return {
		amount: formatMetric(intl, metric, rest, most),
		share: all > 0 ? formatShare(intl, rest / all) : '',
	};
}
