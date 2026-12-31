import { usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button, ProductIcon } from '@orchbee/ui/components';
import type * as React from 'react';

import { AgentProviderIcon } from '../../../../../agent-provider-icon';
import type { UsageChartLook } from '../../../../types/workbench-usage-page';
import type { UsageAccount } from '../../model/usageAccounts';
import type { UsageSpan } from '../../model/usage-clock';
import type { UsageMoment, UsageTime } from '../../model/usage-range';
import type { UsageTable } from '../../model/usage-table';
import type { UsageFilters } from '../../model/usage-view';
import { memberName } from '../../utils/memberName';
import { formatShare } from '../../utils/usage-format';
import { FormSwitch } from '../form-switch/FormSwitch';
import { TimeRange } from '../time-range/TimeRange';
import { TimeSwitch } from '../time-switch/TimeSwitch';
import styles from './UsageBar.module.css';

interface UsageFilterChip {
	readonly key: string;
	readonly name: string;
	readonly onDrop: () => void;
}

interface UsageBarProps extends UsageChartLook {
	/** The account that is shown alone, as it is with its cycle. */
	readonly account: UsageAccount | null;
	/** What the page is narrowed to, each taken off by a press. */
	readonly chips: readonly UsageFilterChip[];
	/** Whether all records are read. */
	readonly complete: boolean;
	readonly filters: UsageFilters;
	/** The switch of the machines; null where there is but one. */
	readonly machines: React.ReactNode;
	readonly moment: UsageMoment;
	/** How much of all records was read; null once there is nothing more to read. */
	readonly reading: number | null;
	readonly shareButton: React.RefObject<HTMLButtonElement | null>;
	/** From when to when the time shown goes, also where that lies ahead. */
	readonly span: UsageSpan;
	readonly table: UsageTable;
	readonly time: UsageTime;
	/** Goes back from a time that none of the switches name. */
	readonly onLeave: () => void;
	readonly onPick: (span: UsageSpan) => void;
	readonly onShare: () => void;
	readonly onShow: (time: UsageTime) => void;
}

/**
 * The first line of the page: everything that says what is counted, and beside it how the chart is
 * drawn and the way to share it. The machines, which can be many, have a line of their own below, so
 * that no other choice moves them. It all stays in sight as the rest scrolls, but on a page so narrow
 * that it takes several lines anyway.
 */
export function UsageBar({
	account,
	chart,
	chips,
	complete,
	filters,
	machines,
	moment,
	onChart,
	onLeave,
	onPick,
	onShare,
	onShow,
	reading,
	shareButton,
	span,
	table,
	time,
}: UsageBarProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div className={styles['root']}>
			<div className={styles['line']}>
				<div className={styles['filters']}>
					<div className={styles['times']}>
						<TimeSwitch time={time} onShow={onShow} />
					</div>
					<div className={styles['range']}>
						<TimeRange
							filters={filters}
							moment={moment}
							span={span}
							table={table}
							time={time}
							onPick={onPick}
							onShow={onShow}
						/>
					</div>
					{time.kind === 'preset' ? null : (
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
					)}
					{chips.map(({ key, name, onDrop }) => (
						<button key={key} className={styles['chip']} type='button' onClick={onDrop}>
							<span className={styles['name']}>{name}</span>
							<ProductIcon name='close' />
						</button>
					))}
				</div>
				<div className={styles['end']}>
					{reading === null ? null : (
						<p className={styles['reading']} role='status'>
							{intl.formatMessage(usagePageMessages.reading, { share: formatShare(intl, reading) })}
						</p>
					)}
					<div className={styles['form']}>
						<FormSwitch chart={chart} onChart={onChart} />
					</div>
					{/* A picture lasts, so it waits for all records and for the machines not heard yet. */}
					<Button
						ref={shareButton}
						aria-haspopup='dialog'
						className={styles['share']}
						disabled={!complete}
						size='xs'
						variant='outline'
						onClick={onShare}
					>
						<ProductIcon name='share' />
						{intl.formatMessage(usagePageMessages.share)}
					</Button>
				</div>
				{machines === null ? null : <div className={styles['machines']}>{machines}</div>}
			</div>
		</div>
	);
}
