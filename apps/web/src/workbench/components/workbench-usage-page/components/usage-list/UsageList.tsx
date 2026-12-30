import { usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { UsageColor } from '../../model/usage-colors';
import { CutName } from '../cut-name/CutName';
import { IconAction } from '../icon-action/IconAction';
import styles from './UsageList.module.css';

export interface UsageListRow {
	readonly key: string;
	readonly name: string;
	/** What tells it from others of the same name, such as where a folder lies. */
	readonly detail?: string | undefined;
	readonly icon?: React.ReactNode;
	readonly amount: string;
	readonly share: string;
	/** How much of the longest bar its own fills, from 0 to 1. */
	readonly length: number;
	/** The color it has in the chart, where that shows it. */
	readonly color?: UsageColor | undefined;
	/** Whether the person chose it. */
	readonly chosen?: boolean;
	/** Whether it is a part of the row before it. */
	readonly inner?: boolean;
}

interface UsageListProps {
	/** How many more there are than `rows` holds. */
	readonly more?: number;
	/** What the list says beyond its rows. */
	readonly note?: string | null;
	/** Whether the chart is divided by what the list holds. */
	readonly painted: boolean;
	/** Whether it steps back behind the lists that people look at every day. */
	readonly quiet: boolean;
	readonly rows: readonly UsageListRow[];
	readonly title: string;
	readonly onClear?: () => void;
	/** Divides the chart by what the list holds; null where that would not add up. */
	readonly onPaint: (() => void) | null;
	/** Chooses a row, or no longer; null for rows that only tell. */
	readonly onPress: ((row: UsageListRow) => void) | null;
	/** Told which rows are drawn, for what is only read for those. */
	readonly onShown?: ((keys: readonly string[]) => void) | undefined;
}

const FIRST_ROWS = 6;

/**
 * What each member of one dimension used, the most first, each on a bar of its share. Every row is a
 * switch: the page counts those that are on, or all while none is.
 */
export function UsageList({
	more = 0,
	note = null,
	onClear,
	onPaint,
	onPress,
	onShown,
	painted,
	quiet,
	rows,
	title,
}: UsageListProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const heading = React.useId();
	const [open, setOpen] = React.useState(false);
	const foldable = rows.length > FIRST_ROWS + 1;
	// What the person chose stays in sight, so that they can take it back.
	const shown =
		foldable && !open
			? rows.filter(({ chosen }, index) => index < FIRST_ROWS || chosen === true)
			: rows;
	const narrowed = rows.some(({ chosen }) => chosen === true);
	const keys = shown.map(({ key }) => key).join('\n');
	React.useEffect(() => {
		onShown?.(keys === '' ? [] : keys.split('\n'));
	}, [keys, onShown]);
	return (
		<section
			aria-labelledby={heading}
			className={styles['root']}
			data-quiet={quiet ? '' : undefined}
		>
			<header className={styles['head']}>
				<h3 className={styles['title']} id={heading}>
					{title}
				</h3>
				{narrowed ? (
					<button className={styles['quiet']} type='button' onClick={onClear}>
						{intl.formatMessage(usagePageMessages.listClear)}
					</button>
				) : null}
				{onPaint === null ? null : (
					<IconAction
						icon='graph'
						label={intl.formatMessage(usagePageMessages.listPaint, { list: title })}
						pressed={painted}
						onPress={onPaint}
					/>
				)}
			</header>
			<ul className={styles['rows']}>
				{shown.map((row) => {
					const said = (
						<>
							{quiet && row.color?.hue === undefined ? null : (
								<svg
									aria-hidden='true'
									className={styles['bar']}
									data-hue={row.color?.hue}
									data-step={row.color?.step}
									preserveAspectRatio='none'
								>
									<rect height='100%' rx={4} width={`${Math.max(0.5, row.length * 100)}%`} />
								</svg>
							)}
							{row.icon === undefined ? null : <span className={styles['icon']}>{row.icon}</span>}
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
					return (
						<li key={row.key} data-inner={row.inner ? '' : undefined} data-lights={row.color?.part}>
							{onPress === null ? (
								<span className={styles['row']}>{said}</span>
							) : (
								<button
									aria-pressed={row.chosen === true}
									className={styles['row']}
									data-aside={narrowed && row.chosen !== true ? '' : undefined}
									type='button'
									onClick={() => onPress(row)}
								>
									{said}
								</button>
							)}
						</li>
					);
				})}
			</ul>
			{open && more > 0 ? (
				<p className={styles['more']}>
					{intl.formatMessage(usagePageMessages.listMore, { count: more })}
				</p>
			) : null}
			{foldable ? (
				<button
					aria-expanded={open}
					className={styles['fold']}
					type='button'
					onClick={() => setOpen(!open)}
				>
					{open
						? intl.formatMessage(usagePageMessages.listFewer)
						: intl.formatMessage(usagePageMessages.listAll, { count: rows.length + more })}
				</button>
			) : null}
			{note === null ? null : <p className={styles['note']}>{note}</p>}
		</section>
	);
}
