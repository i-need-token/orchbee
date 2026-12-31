import { usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Popover, PopoverContent, PopoverTrigger } from '@orchbee/ui/components';
import * as React from 'react';

import type { UsageSpan } from '../../model/usage-clock';
import { hasTime, movedTime, type UsageMoment, type UsageTime } from '../../model/usage-range';
import type { UsageTable } from '../../model/usage-table';
import type { UsageFilters } from '../../model/usage-view';
import { formatCycle, formatSpan } from '../../utils/time-format';
import { IconAction } from '../icon-action/IconAction';
import { DayPicker } from './components/day-picker/DayPicker';
import styles from './TimeRange.module.css';

interface TimeRangeProps {
	readonly filters: UsageFilters;
	readonly moment: UsageMoment;
	/** From when to when the time shown goes, also where that lies ahead. */
	readonly span: UsageSpan;
	readonly table: UsageTable;
	readonly time: UsageTime;
	readonly onPick: (span: UsageSpan) => void;
	readonly onShow: (time: UsageTime) => void;
}

/**
 * From when to when the numbers go, with a calendar for any other time. The steps to both sides stand
 * before it, where they stay as the dates grow longer and shorter.
 */
export function TimeRange({
	filters,
	moment,
	onPick,
	onShow,
	span,
	table,
	time,
}: TimeRangeProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const [open, setOpen] = React.useState(false);
	const { now } = moment;
	const all = time.kind === 'preset' && time.preset === 'all';
	const step = (by: -1 | 1): React.ReactNode => (
		<IconAction
			disabled={all || !hasTime(span, by, moment)}
			icon={by === -1 ? 'chevron-left' : 'chevron-right'}
			label={intl.formatMessage(
				by === -1 ? usagePageMessages.timeEarlier : usagePageMessages.timeLater,
			)}
			onPress={() => onShow(movedTime(time, by))}
		/>
	);
	return (
		<div className={styles['root']}>
			{step(-1)}
			{step(1)}
			<Popover open={open} onOpenChange={setOpen}>
				<PopoverTrigger className={styles['dates']}>
					{time.kind === 'cycle' ? formatCycle(intl, span, now) : formatSpan(intl, span, now)}
				</PopoverTrigger>
				<PopoverContent
					align='start'
					aria-label={intl.formatMessage(usagePageMessages.timeChoose)}
					className={styles['menu']}
				>
					<DayPicker
						all={all}
						filters={filters}
						moment={moment}
						span={span}
						table={table}
						onAll={() => {
							onShow({ back: 0, kind: 'preset', preset: 'all' });
							setOpen(false);
						}}
						onPick={(picked, done) => {
							onPick(picked);
							if (done) setOpen(false);
						}}
					/>
				</PopoverContent>
			</Popover>
		</div>
	);
}
