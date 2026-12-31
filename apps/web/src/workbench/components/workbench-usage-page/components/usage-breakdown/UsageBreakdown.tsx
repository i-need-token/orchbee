import { usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { ShownUsage } from '../../hooks/useShownUsage';
import { REST_COLOR } from '../../model/usage-colors';
import type { UsageDimension, UsageMember, UsageTable } from '../../model/usage-table';
import type { UsageMetric, UsageSplit } from '../../model/usage-view';
import { METRIC_MESSAGES } from '../../utils/metric-messages';
import { listColumns, listTitle, toldApart } from '../../utils/usage-lists';
import {
	kindRows,
	memberRows,
	restAmounts,
	speedRows,
	type UsageListRow,
} from '../../utils/usage-rows';
import { CutName } from '../../../cut-name/CutName';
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
	readonly onChoose: (metric: UsageMetric) => void;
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
 * Where the number comes from: one list, whose names stand for the colors of the chart above it, with
 * all that is counted of each. A press on another heading divides both anew, one on a column makes
 * the page count in it, and one on a row counts that alone.
 */
export function UsageBreakdown({
	metric,
	nameOf,
	onChoose,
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
	const headings = splits.filter((each, place) => open || place < FIRST_SPLITS || each === split);
	const columns = listColumns(split);
	const lead = columns.includes(metric) ? metric : 'tokens';
	const cells = (said: Pick<UsageListRow, 'amounts' | 'share'> | null): React.ReactNode => (
		<>
			<span className={styles['share']} role='cell'>
				{said?.share}
			</span>
			{columns.map((column) => (
				<span
					key={column}
					className={styles['amount']}
					data-lead={column === lead ? '' : undefined}
					data-metric={column}
					role='cell'
				>
					{said?.amounts.get(column)}
				</span>
			))}
		</>
	);
	const rest =
		all || split === 'kind'
			? null
			: restAmounts(
					intl,
					{ dimension: split, metric, shown },
					new Set(drawn.map(({ key }) => key)),
				);
	return (
		<div className={styles['root']} data-lead={lead} role='table'>
			<div className={styles['head']} role='row'>
				<div className={styles['splits']} role='columnheader'>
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
								{intl.formatMessage(listTitle(each))}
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
				</div>
				<span className={styles['share']} role='columnheader'>
					{intl.formatMessage(usagePageMessages.listShare)}
				</span>
				{columns.map((column) => (
					<span
						key={column}
						aria-sort={column === lead ? 'descending' : undefined}
						className={styles['amount']}
						data-lead={column === lead ? '' : undefined}
						data-metric={column}
						role='columnheader'
					>
						<button className={styles['column']} type='button' onClick={() => onChoose(column)}>
							{intl.formatMessage(METRIC_MESSAGES[column])}
						</button>
					</span>
				))}
			</div>
			{drawn.map((row) => {
				const { chosen = false, color, detail, inner = false, key, name } = row;
				const named = (
					<>
						<CutName text={name} />
						{detail === undefined ? null : <span className={styles['detail']}>{detail}</span>}
					</>
				);
				return (
					<div
						key={key}
						className={styles['row']}
						data-aside={narrowed && !chosen ? '' : undefined}
						data-chosen={chosen ? '' : undefined}
						data-inner={inner ? '' : undefined}
						data-lights={colored ? (color?.part ?? 'rest') : undefined}
						role='row'
					>
						<span className={styles['name']} role='cell'>
							{colored && !inner ? <PartSwatch color={color ?? REST_COLOR} /> : null}
							{split === 'kind' || inner ? (
								<span className={styles['words']}>{named}</span>
							) : (
								<button
									aria-pressed={chosen}
									className={styles['press']}
									type='button'
									onClick={() => onToggle(split, key)}
								>
									<span className={styles['words']}>{named}</span>
								</button>
							)}
						</span>
						{cells(row)}
					</div>
				);
			})}
			{foldable ? (
				<div
					className={styles['row']}
					data-lights={colored && !all ? 'rest' : undefined}
					data-rest=''
					role='row'
				>
					<span className={styles['name']} role='cell'>
						{colored && !all ? <PartSwatch color={REST_COLOR} /> : null}
						<button
							aria-expanded={all}
							className={styles['press']}
							type='button'
							onClick={() => setWhole(all ? null : split)}
						>
							{all
								? intl.formatMessage(usagePageMessages.listFewer)
								: intl.formatMessage(usagePageMessages.listOthers, {
										count: rows.length + more - drawn.length,
									})}
						</button>
					</span>
					{cells(rest)}
				</div>
			) : null}
		</div>
	);
}
