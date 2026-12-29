import { type MessageDescriptor, usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Popover, PopoverContent, PopoverTrigger, ProductIcon } from '@orchbee/ui/components';
import * as React from 'react';

import { AgentProviderIcon } from '../../../../../agent-provider-icon';
import type { UsageAccount } from '../../model/usageAccounts';
import type { UsageSpan } from '../../model/usage-clock';
import {
	CALENDAR_PRESETS,
	hasTime,
	LAST_PRESETS,
	movedTime,
	type UsageMoment,
	type UsagePreset,
	type UsageTime,
} from '../../model/usage-range';
import type { UsageTable } from '../../model/usage-table';
import type { UsageFilters } from '../../model/usage-view';
import { memberName } from '../../utils/memberName';
import { formatCycle, formatSpan } from '../../utils/time-format';
import { IconAction } from '../icon-action/IconAction';
import { PageSwitch } from '../../../page-switch/PageSwitch';
import { DayPicker } from './components/day-picker/DayPicker';
import styles from './TimeBar.module.css';

interface TimeBarProps {
	/** The account that is shown alone, as it is with its cycle. */
	readonly account: UsageAccount | null;
	/** What stands at the end of the toolbar. */
	readonly children: React.ReactNode;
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

interface TimeName {
	readonly message: MessageDescriptor;
	readonly count?: number;
}

const NAMES: Readonly<Record<Exclude<UsagePreset, 'all'>, TimeName>> = {
	month: { message: usagePageMessages.timeMonth },
	'one-day': { count: 24, message: usagePageMessages.timeHours },
	'one-hour': { count: 1, message: usagePageMessages.timeHours },
	'one-year': { count: 1, message: usagePageMessages.timeYears },
	quarter: { message: usagePageMessages.timeQuarter },
	'seven-days': { count: 7, message: usagePageMessages.timeDays },
	'thirty-days': { count: 30, message: usagePageMessages.timeDays },
	'three-months': { count: 3, message: usagePageMessages.timeMonths },
	today: { message: usagePageMessages.timeToday },
	week: { message: usagePageMessages.timeWeek },
	year: { message: usagePageMessages.timeYear },
};

/** The page's toolbar: which time the page shows. Every usual one is one press away, and a calendar holds the others. */
export function TimeBar({
	account,
	children,
	filters,
	moment,
	onLeave,
	onPick,
	onShow,
	span,
	table,
	time,
}: TimeBarProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const [open, setOpen] = React.useState(false);
	const { now } = moment;
	const steady = time.kind === 'preset' && time.preset === 'all';
	const apart = time.kind !== 'preset';
	const chosen = time.kind === 'preset' ? time.preset : null;
	const choices = <Preset extends keyof typeof NAMES>(presets: readonly Preset[]) =>
		presets.map((value) => {
			const { count, message } = NAMES[value];
			return { label: intl.formatMessage(message, { count }), value };
		});
	const among = <Preset extends UsagePreset>(presets: readonly Preset[]): Preset | null =>
		presets.find((preset) => preset === chosen) ?? null;
	const show = (preset: UsagePreset): void => onShow({ back: 0, kind: 'preset', preset });
	const step = (by: -1 | 1): React.ReactNode => (
		<IconAction
			disabled={steady || !hasTime(span, by, moment)}
			icon={by === -1 ? 'chevron-left' : 'chevron-right'}
			label={intl.formatMessage(
				by === -1 ? usagePageMessages.timeEarlier : usagePageMessages.timeLater,
			)}
			onPress={() => onShow(movedTime(time, by))}
		/>
	);
	return (
		<div className={styles['root']}>
			<PageSwitch
				choices={choices(LAST_PRESETS)}
				label={intl.formatMessage(usagePageMessages.timeLast)}
				lead={intl.formatMessage(usagePageMessages.timeLast)}
				value={among(LAST_PRESETS)}
				onChoose={show}
			/>
			<PageSwitch
				choices={choices(CALENDAR_PRESETS)}
				label={intl.formatMessage(usagePageMessages.timeCalendar)}
				value={among(CALENDAR_PRESETS)}
				onChoose={show}
			/>
			<div className={styles['line']}>
				<div className={styles['span']} data-apart={apart ? '' : undefined}>
					{step(-1)}
					<Popover open={open} onOpenChange={setOpen}>
						<PopoverTrigger className={styles['dates']}>
							{account === null ? (
								<ProductIcon name='calendar' />
							) : (
								<>
									<AgentProviderIcon agents={[account.agent]} gradientPrefix='usage-time' />
									<span className={styles['account']}>
										{memberName(intl, 'account', { key: '', name: account.name })}
									</span>
								</>
							)}
							<span>
								{time.kind === 'cycle' ? formatCycle(intl, span, now) : formatSpan(intl, span, now)}
							</span>
						</PopoverTrigger>
						<PopoverContent
							align='end'
							aria-label={intl.formatMessage(usagePageMessages.timeChoose)}
							className={styles['menu']}
						>
							<DayPicker
								all={steady}
								filters={filters}
								moment={moment}
								span={span}
								table={table}
								onAll={() => {
									show('all');
									setOpen(false);
								}}
								onPick={(picked, done) => {
									onPick(picked);
									if (done) setOpen(false);
								}}
							/>
						</PopoverContent>
					</Popover>
					{apart ? (
						<IconAction
							icon='close'
							label={intl.formatMessage(usagePageMessages.timeBack)}
							onPress={onLeave}
						/>
					) : null}
					{step(1)}
				</div>
				{children}
			</div>
		</div>
	);
}
