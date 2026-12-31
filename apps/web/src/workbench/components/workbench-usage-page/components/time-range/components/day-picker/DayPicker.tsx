import { usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button, Input } from '@orchbee/ui/components';
import * as React from 'react';

import {
	clockDate,
	dayStart,
	MINUTES_A_DAY,
	MINUTES_AN_HOUR,
	monthStart,
	type UsageSpan,
	weekStart,
} from '../../../../model/usage-clock';
import type { UsageMoment } from '../../../../model/usage-range';
import type { UsageTable } from '../../../../model/usage-table';
import { tokensByDay, type UsageFilters } from '../../../../model/usage-view';
import { formatTokens } from '../../../../utils/usage-format';
import { IconAction } from '../../../icon-action/IconAction';
import styles from './DayPicker.module.css';

interface DayPickerProps {
	/** Whether everything since the first record is shown. */
	readonly all: boolean;
	/** What the days are counted by. */
	readonly filters: UsageFilters;
	readonly moment: UsageMoment;
	/** The time shown. */
	readonly span: UsageSpan;
	readonly table: UsageTable;
	readonly onAll: () => void;
	/** Told a time, and whether the person has chosen all of it. */
	readonly onPick: (span: UsageSpan, done: boolean) => void;
}

const ON_CLOCK = { timeZone: 'UTC' } as const;
const DAYS_A_WEEK = 7;
const MINUTE_MILLISECONDS = 60_000;
/** The shortest bar below a day with any use, in percent of the day's width, and the longest. */
const [LEAST_BAR, MOST_BAR] = [8, 60];
const DATE_CHARACTERS = 'YYYY-MM-DDTHH:MM'.length;

/** `minute` as a field for a day and a time holds it. */
function fieldValue(minute: number): string {
	return clockDate(minute).toISOString().slice(0, DATE_CHARACTERS);
}

/** The last minute of a day stands for its end, which a clock already counts to the next. */
function endInField(to: number): number {
	return to === dayStart(to) ? to - 1 : to;
}

function endFromField(minute: number): number {
	return minute + 1 === dayStart(minute + 1) ? minute + 1 : minute;
}

/**
 * Any time of one's own: one press for the first day and one for the last, or both ends by the hour.
 * The bars below the days say how much was used in them. The keyboard has the fields, which reach
 * every day and hour that the calendar does.
 */
export function DayPicker({
	all,
	filters,
	moment,
	onAll,
	onPick,
	span,
	table,
}: DayPickerProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { first, now } = moment;
	const today = dayStart(now);
	const used = React.useMemo(() => tokensByDay(table, filters), [filters, table]);
	const most = [...used.values()].reduce((largest, amount) => Math.max(largest, amount), 1);
	// The later of the two months shown is the one that the time shown ends in.
	const [month, setMonth] = React.useState(() => monthStart(Math.min(span.to - 1, today), -1));
	const [began, setBegan] = React.useState<number | null>(null);
	const [near, setNear] = React.useState(today);
	const chosen =
		began === null
			? { from: span.from, to: Math.min(span.to, today + MINUTES_A_DAY) }
			: { from: Math.min(began, near), to: Math.max(began, near) + MINUTES_A_DAY };

	const press = (day: number): void => {
		if (began === null) {
			setBegan(day);
			setNear(day);
			return;
		}
		onPick({ from: Math.min(began, day), to: Math.max(began, day) + MINUTES_A_DAY }, true);
	};
	const type = (end: 'from' | 'to', value: string): void => {
		const minute = Date.parse(`${value}:00Z`) / MINUTE_MILLISECONDS;
		// A field that is not filled in yet says nothing.
		if (Number.isNaN(minute)) return;
		const length = span.to - span.from;
		if (end === 'from') {
			const to = minute < span.to ? span.to : minute + Math.max(MINUTES_AN_HOUR, length);
			onPick({ from: minute, to }, false);
			return;
		}
		const to = endFromField(minute);
		onPick({ from: to > span.from ? span.from : to - length, to }, false);
	};

	const grid = (start: number): React.ReactNode => {
		const days = (monthStart(start, 1) - start) / MINUTES_A_DAY;
		const lead = (start - weekStart(start)) / MINUTES_A_DAY;
		return (
			<div key={start} className={styles['month']}>
				<h4 className={styles['name']}>
					{intl.formatDate(clockDate(start), { ...ON_CLOCK, month: 'long', year: 'numeric' })}
				</h4>
				<div aria-hidden='true' className={styles['week']}>
					{Array.from({ length: DAYS_A_WEEK }, (_, day) => (
						<span key={day}>
							{intl.formatDate(clockDate(weekStart(start) + day * MINUTES_A_DAY), {
								...ON_CLOCK,
								weekday: 'narrow',
							})}
						</span>
					))}
				</div>
				<div className={styles['days']}>
					{Array.from({ length: lead }, (_, day) => (
						<span key={-1 - day} />
					))}
					{Array.from({ length: days }, (_, index) => {
						const day = start + index * MINUTES_A_DAY;
						const amount = used.get(day) ?? 0;
						const inside = day + MINUTES_A_DAY > chosen.from && day < chosen.to;
						return (
							<button
								key={day}
								aria-label={intl.formatMessage(usagePageMessages.daysUsed, {
									amount: formatTokens(intl, amount),
									day: intl.formatDate(clockDate(day), { ...ON_CLOCK, dateStyle: 'long' }),
								})}
								aria-pressed={inside}
								className={styles['day']}
								data-first={inside && day <= chosen.from ? '' : undefined}
								data-last={inside && day + MINUTES_A_DAY >= chosen.to ? '' : undefined}
								disabled={day > today || day < dayStart(first)}
								tabIndex={-1}
								type='button'
								onClick={() => press(day)}
								onPointerEnter={() => setNear(day)}
							>
								{index + 1}
								{amount === 0 ? null : <DayBar share={amount / most} />}
							</button>
						);
					})}
				</div>
			</div>
		);
	};
	return (
		<div className={styles['root']}>
			<div className={styles['months']} onPointerLeave={() => setNear(began ?? today)}>
				<span className={styles['turn']}>
					<IconAction
						disabled={month <= first}
						icon='chevron-left'
						label={intl.formatMessage(usagePageMessages.daysBefore)}
						onPress={() => setMonth(monthStart(month, -1))}
					/>
				</span>
				{grid(month)}
				{grid(monthStart(month, 1))}
				<span className={styles['turn']}>
					<IconAction
						disabled={monthStart(month, 1) >= monthStart(now)}
						icon='chevron-right'
						label={intl.formatMessage(usagePageMessages.daysAfter)}
						onPress={() => setMonth(monthStart(month, 1))}
					/>
				</span>
			</div>
			<div className={styles['ends']}>
				<label className={styles['end']}>
					{intl.formatMessage(usagePageMessages.daysFrom)}
					<Input
						type='datetime-local'
						value={fieldValue(span.from)}
						onChange={(event) => type('from', event.target.value)}
					/>
				</label>
				<label className={styles['end']}>
					{intl.formatMessage(usagePageMessages.daysTo)}
					<Input
						type='datetime-local'
						value={fieldValue(endInField(span.to))}
						onChange={(event) => type('to', event.target.value)}
					/>
				</label>
				<Button aria-pressed={all} size='sm' variant={all ? 'secondary' : 'ghost'} onClick={onAll}>
					{intl.formatMessage(usagePageMessages.timeAll)}
				</Button>
			</div>
		</div>
	);
}

/** How much was used in a day beside the day with the most, whose bar is the longest. */
function DayBar({ share }: { readonly share: number }): React.ReactNode {
	// Most days are far below the busiest one, and their bars would all look alike.
	const width = Math.max(LEAST_BAR, Math.sqrt(share) * MOST_BAR);
	return (
		<svg aria-hidden='true' className={styles['used']}>
			<rect height='100%' rx={1} width={`${width}%`} x={`${(100 - width) / 2}%`} />
		</svg>
	);
}
