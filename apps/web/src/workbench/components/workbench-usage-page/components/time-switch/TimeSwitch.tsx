import { type MessageDescriptor, usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type * as React from 'react';

import { PageSwitch } from '../../../page-switch/PageSwitch';
import type { UsagePreset, UsageTime } from '../../model/usage-range';

interface TimeSwitchProps {
	readonly time: UsageTime;
	readonly onShow: (time: UsageTime) => void;
}

type Unit = 'day' | 'hour' | 'month' | 'quarter' | 'week' | 'year';

interface UnitTimes {
	readonly name: MessageDescriptor;
	/** So much time up to now, in words. */
	readonly last: UsagePreset;
	readonly length: readonly [message: MessageDescriptor, count: number];
	/** The same length as the calendar draws it. */
	readonly calendar?: readonly [preset: UsagePreset, name: MessageDescriptor];
}

const UNITS: Readonly<Record<Unit, UnitTimes>> = {
	hour: {
		last: 'one-hour',
		length: [usagePageMessages.timeHours, 1],
		name: usagePageMessages.timeUnitHour,
	},
	day: {
		calendar: ['today', usagePageMessages.timeToday],
		last: 'one-day',
		length: [usagePageMessages.timeHours, 24],
		name: usagePageMessages.timeUnitDay,
	},
	week: {
		calendar: ['week', usagePageMessages.timeWeek],
		last: 'seven-days',
		length: [usagePageMessages.timeDays, 7],
		name: usagePageMessages.timeUnitWeek,
	},
	month: {
		calendar: ['month', usagePageMessages.timeMonth],
		last: 'thirty-days',
		length: [usagePageMessages.timeDays, 30],
		name: usagePageMessages.timeUnitMonth,
	},
	quarter: {
		calendar: ['quarter', usagePageMessages.timeQuarter],
		last: 'three-months',
		length: [usagePageMessages.timeMonths, 3],
		name: usagePageMessages.timeUnitQuarter,
	},
	year: {
		calendar: ['year', usagePageMessages.timeYear],
		last: 'one-year',
		length: [usagePageMessages.timeYears, 1],
		name: usagePageMessages.timeUnitYear,
	},
};
const ORDER = ['hour', 'day', 'week', 'month', 'quarter', 'year'] as const;

/** How much time the page shows, and whether that ends now or is the calendar's own. */
export function TimeSwitch({ onShow, time }: TimeSwitchProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const chosen = time.kind === 'preset' ? time.preset : null;
	const unit =
		ORDER.find((each) => chosen === UNITS[each].last || chosen === UNITS[each].calendar?.[0]) ??
		null;
	const onCalendar = unit !== null && chosen === UNITS[unit].calendar?.[0];
	const show = (preset: UsagePreset): void => onShow({ back: 0, kind: 'preset', preset });
	const { calendar, last, length } = UNITS[unit ?? 'hour'];
	return (
		<>
			<PageSwitch
				choices={ORDER.map((value) => ({
					label: intl.formatMessage(UNITS[value].name),
					value,
				}))}
				label={intl.formatMessage(usagePageMessages.timeUnit)}
				value={unit}
				onChoose={(next) => {
					const { calendar: named, last: upToNow } = UNITS[next];
					show(onCalendar && named !== undefined ? named[0] : upToNow);
				}}
			/>
			{unit === null || calendar === undefined ? null : (
				<PageSwitch
					choices={[
						{
							label: intl.formatMessage(usagePageMessages.timeLastOf, {
								time: intl.formatMessage(length[0], { count: length[1] }),
							}),
							value: 'last',
						},
						{ label: intl.formatMessage(calendar[1]), value: 'calendar' },
					]}
					label={intl.formatMessage(usagePageMessages.timeCalendar)}
					value={onCalendar ? 'calendar' : 'last'}
					onChoose={(next) => show(next === 'last' ? last : calendar[0])}
				/>
			)}
		</>
	);
}
