import { usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Popover, PopoverContent, PopoverTrigger, ProductIcon } from '@orchbee/ui/components';
import * as React from 'react';

import { AgentProviderIcon } from '../../../../../agent-provider-icon';
import type { UsageAccount } from '../../model/usageAccounts';
import type { UsageSpan } from '../../model/usage-clock';
import { hasTime, movedTime, type UsageMoment, type UsageTime } from '../../model/usage-range';
import type { UsageTable } from '../../model/usage-table';
import type { UsageFilters } from '../../model/usage-view';
import { memberName } from '../../utils/memberName';
import { formatCycle, formatTitle } from '../../utils/time-format';
import { IconAction } from '../icon-action/IconAction';
import { DayPicker } from './components/day-picker/DayPicker';
import styles from './TimeLine.module.css';

interface TimeChip {
	readonly key: string;
	readonly name: string;
	readonly onDrop: () => void;
}

interface TimeLineProps {
	/** The account that is shown alone, as it is with its cycle. */
	readonly account: UsageAccount | null;
	/** What the page is narrowed to, each taken off by a press. */
	readonly chips: readonly TimeChip[];
	readonly filters: UsageFilters;
	readonly moment: UsageMoment;
	/** From when to when the time shown goes, also where that lies ahead. */
	readonly span: UsageSpan;
	readonly table: UsageTable;
	readonly time: UsageTime;
	/** Goes back from a time that none of the switches name. */
	readonly onLeave: () => void;
	readonly onPick: (span: UsageSpan) => void;
	readonly onShow: (time: UsageTime) => void;
}

/** From when to when the numbers go, a step to both sides, and a calendar for any other time. */
export function TimeLine({
	account,
	chips,
	filters,
	moment,
	onLeave,
	onPick,
	onShow,
	span,
	table,
	time,
}: TimeLineProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const [open, setOpen] = React.useState(false);
	const { now } = moment;
	const all = time.kind === 'preset' && time.preset === 'all';
	const apart = time.kind !== 'preset';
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
			<Popover open={open} onOpenChange={setOpen}>
				<PopoverTrigger className={styles['dates']}>
					{time.kind === 'cycle' ? formatCycle(intl, span, now) : formatTitle(intl, span, now)}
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
			{step(1)}
			{apart ? (
				<button className={styles['chip']} type='button' onClick={onLeave}>
					{account === null ? null : (
						<AgentProviderIcon agents={[account.agent]} gradientPrefix='usage-time' />
					)}
					<span className={styles['name']}>
						{account === null
							? intl.formatMessage(usagePageMessages.timeBack)
							: memberName(intl, 'account', { key: '', name: account.name })}
					</span>
					<ProductIcon name='close' />
				</button>
			) : null}
			{chips.map(({ key, name, onDrop }) => (
				<button key={key} className={styles['chip']} type='button' onClick={onDrop}>
					<span className={styles['name']}>{name}</span>
					<ProductIcon name='close' />
				</button>
			))}
		</div>
	);
}
