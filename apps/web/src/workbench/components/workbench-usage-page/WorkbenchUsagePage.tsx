import { useMemoizedFn } from '@orchbee/foundation/react';
import { usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import * as React from 'react';

import type { UsageChartLook, UsagePageSource } from '../../types/workbench-usage-page';
import { PageMessage } from '../page-message/PageMessage';
import { AccountLimitsTable } from './components/account-limits-table/AccountLimitsTable';
import { FormSwitch } from './components/form-switch/FormSwitch';
import { PageNotices } from './components/page-notices/PageNotices';
import { ShareDialog } from './components/share-dialog/ShareDialog';
import { TimeLine } from './components/time-line/TimeLine';
import { TimeSwitch } from './components/time-switch/TimeSwitch';
import { UsageBreakdown } from './components/usage-breakdown/UsageBreakdown';
import { UsageFigure } from './components/usage-figure/UsageFigure';
import { useNow } from './hooks/useNow';
import { useShownUsage } from './hooks/useShownUsage';
import { estimatedAccounts } from './model/estimatedAccounts';
import { usageAccounts } from './model/usageAccounts';
import { MINUTES_A_DAY, minuteOnClock } from './model/usage-clock';
import type { UsageMoment } from './model/usage-range';
import {
	USAGE_DIMENSIONS,
	type UsageDimension,
	type UsageMember,
	usageTable,
} from './model/usage-table';
import { tokensByMember, type UsageSplit, usageSums } from './model/usage-view';
import { UsagePageModel } from './model/UsagePageModel';
import type { MachineReading } from './model/UsageReports';
import { memberName } from './utils/memberName';
import { formatShare } from './utils/usage-format';
import { saysAnything } from './utils/usage-lists';
import { usageNotes } from './utils/usageNotes';
import styles from './WorkbenchUsagePage.module.css';

export interface WorkbenchUsagePageProps extends UsageChartLook {
	/** Whether the person can see the page: its Panel shows it, in a window that is not out of sight. */
	readonly inSight: boolean;
	/** Whether the person has Orchbee show what their accounts may still use. */
	readonly limitsShown: boolean;
	readonly source: UsagePageSource;
}

/** What the number can be divided by, what most people look for first. */
const SPLITS = [
	'model',
	'agent',
	'project',
	'conversation',
	'machine',
	'writer',
	'kind',
	'worktree',
	'speed',
	'account',
] as const;
/** From this share of one Agent on, a division by Agent says nothing. */
const NEARLY_ALL = 0.9;

/**
 * The page of what the Agents used and what their providers still allow them: five numbers, how the
 * chosen one went, and where it came from. A press on a row narrows everything else to it.
 */
export function WorkbenchUsagePage({
	chart,
	inSight,
	limitsShown,
	onChart,
	source,
}: WorkbenchUsagePageProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const model = UsagePageModel.of(source);
	const { reports, titles } = model;
	const choice = React.useSyncExternalStore(model.subscribe, model.getSnapshot);
	const readings = React.useSyncExternalStore(reports.subscribe, reports.getSnapshot);
	const named = React.useSyncExternalStore(titles.subscribe, titles.getSnapshot);
	const now = useNow(inSight);
	const [sharing, setSharing] = React.useState(false);
	const shareButton = React.useRef<HTMLButtonElement>(null);
	React.useEffect(() => {
		reports.show(inSight);
		return () => reports.show(false);
	}, [inSight, reports]);

	const sources = React.useMemo(
		() => readings.flatMap(({ machine, report }) => (report === null ? [] : [{ machine, report }])),
		[readings],
	);
	const table = React.useMemo(() => usageTable(sources), [sources]);
	const { reading, unheard } = progress(readings);
	const complete = reading === null && !unheard;
	const moment = React.useMemo<UsageMoment>(() => {
		const minute = minuteOnClock(now);
		const times = { fineFrom: table.fineFrom, first: table.minute[0] ?? minute, now: minute };
		const accounts = limitsShown ? usageAccounts(sources, now) : [];
		// What is not read yet is not what an account used.
		return { ...times, accounts: complete ? estimatedAccounts(accounts, table, times) : accounts };
	}, [complete, limitsShown, now, sources, table]);
	const { accounts, now: minute } = moment;
	const { metric } = choice;
	const own = React.useMemo(() => {
		const recent = { from: minute - 30 * MINUTES_A_DAY, to: minute + 1 };
		const amounts = [...tokensByMember(table, 'agent', recent).values()];
		const all = amounts.reduce((sum, amount) => sum + amount, 0);
		return amounts.some((amount) => amount > all * NEARLY_ALL) ? 'model' : 'agent';
	}, [minute, table]);
	const split = choice.split ?? own;
	const shown = useShownUsage(table, choice, split, moment, complete);

	const nameOf = React.useMemo(
		() =>
			(dimension: UsageDimension, member: UsageMember): string =>
				memberName(intl, dimension, member, source.machineName, named),
		[intl, named, source],
	);
	const wantTitles = useMemoizedFn((drawn: UsageSplit, keys: readonly string[]) => {
		if (drawn !== 'conversation') return;
		const wanted = new Set(keys);
		titles.want(table.members.conversation.filter(({ key }) => wanted.has(key)));
	});
	React.useEffect(() => titles.retry(), [sources, titles]);
	const empty = table.size === 0;
	const { account, chosen, filters, span, time } = shown;
	const reached = (account?.long ?? account?.short)?.reached;
	const limits = React.useMemo(() => reached?.map(({ to }) => to) ?? [], [reached]);
	if (empty) {
		const waiting = !complete || readings.length === 0;
		return (
			<div className={styles['root']} data-slot='workbench-usage-page'>
				<div className={styles['scroll']}>
					{waiting ? (
						<PageMessage waiting text={intl.formatMessage(usagePageMessages.readingStart)} />
					) : (
						<PageMessage
							detail={intl.formatMessage(usagePageMessages.emptyDetail)}
							text={intl.formatMessage(usagePageMessages.empty)}
						/>
					)}
				</div>
				<PageNotices machineName={source.machineName} readings={readings} />
			</div>
		);
	}

	// A picture lasts, so it waits for all records and for the machines that have not answered yet.
	const onShare = complete ? () => setSharing(true) : null;
	const toolbar = (
		<div className={styles['toolbar']}>
			<TimeSwitch time={time} onShow={(next) => model.show(next)} />
			<div className={styles['end']}>
				{reading === null ? null : (
					<p className={styles['reading']} role='status'>
						{intl.formatMessage(usagePageMessages.reading, { share: formatShare(intl, reading) })}
					</p>
				)}
				<FormSwitch chart={chart} onChart={onChart} />
				{onShare === null ? null : (
					<Button
						ref={shareButton}
						aria-haspopup='dialog'
						className={styles['share']}
						size='xs'
						variant='ghost'
						onClick={onShare}
					>
						{intl.formatMessage(usagePageMessages.share)}
					</Button>
				)}
			</div>
		</div>
	);

	const splits = SPLITS.filter(
		(each) => each === split || saysAnything(each, metric, shown, table),
	);
	const chips = USAGE_DIMENSIONS.flatMap((dimension) =>
		[...(chosen[dimension] ?? [])].map((key) => {
			const member = table.members[dimension].find((other) => other.key === key);
			return {
				key: `${dimension} ${key}`,
				name: nameOf(dimension, member ?? { key, name: key }),
				onDrop: () => model.toggle(dimension, key),
			};
		}),
	);
	const notes = usageNotes(intl, shown, table, moment, complete, nameOf);
	const cycle = time.kind === 'cycle' && time.back === 0 ? time : null;
	const priced = sources[0]?.report.priced ?? '';
	return (
		<div className={styles['root']} data-slot='workbench-usage-page'>
			<div className={styles['scroll']}>
				<div className={styles['page']}>
					{toolbar}
					<UsageFigure
						form={chart.form}
						limits={limits}
						metric={metric}
						moment={moment}
						notes={notes}
						partial={!complete}
						priced={intl.formatMessage(usagePageMessages.aboutPrice, {
							date: intl.formatDate(priced, { dateStyle: 'long', timeZone: 'UTC' }),
						})}
						shown={shown}
						sumsOf={(stretch) => usageSums(table, stretch, filters)}
						timeLine={
							<TimeLine
								account={account}
								chips={chips}
								filters={filters}
								moment={moment}
								span={span}
								table={table}
								time={time}
								onLeave={() => model.leave()}
								onPick={(picked) => model.pick(picked)}
								onShow={(next) => model.show(next)}
							/>
						}
						onChoose={(next) => model.count(next)}
						onLeave={choice.before === null ? null : () => model.leave()}
						onPick={(picked) => model.pick(picked)}
					/>
					<div className={styles['below']}>
						<UsageBreakdown
							metric={metric}
							nameOf={nameOf}
							open={chart.breakdowns}
							shown={shown}
							split={split}
							splits={splits}
							table={table}
							onDivide={(next) => model.divide(next)}
							onOpen={(breakdowns) => onChart({ ...chart, breakdowns })}
							onShown={wantTitles}
							onToggle={(dimension, key) => model.toggle(dimension, key)}
						/>
						<AccountLimitsTable
							accounts={accounts}
							machineMark={source.machineMark}
							now={minute}
							shown={cycle}
							onShow={({ account: key, window }) => {
								if (cycle?.account === key && cycle.window === window) model.leave();
								else model.show({ account: key, back: 0, kind: 'cycle', window });
							}}
						/>
					</div>
					{notes.below.length === 0 ? null : (
						<p className={styles['notes']}>{notes.below.join(' ')}</p>
					)}
				</div>
			</div>
			<PageNotices machineName={source.machineName} readings={readings} />
			<ShareDialog
				chart={chart}
				choice={{ ...choice, split }}
				complete={complete}
				moment={moment}
				nameOf={nameOf}
				open={sharing}
				opener={shareButton}
				table={table}
				onChart={onChart}
				onClose={() => setSharing(false)}
				onDivide={(next) => model.divide(next)}
			/>
		</div>
	);
}

/** Whether a machine has not answered yet, and how much of all records was read; null for all. */
function progress(readings: readonly MachineReading[]): {
	readonly reading: number | null;
	readonly unheard: boolean;
} {
	const still = readings.flatMap(({ report }) => report?.progress ?? []);
	const total = still.reduce((sum, machine) => sum + machine.total, 0);
	const read = still.reduce((sum, machine) => sum + machine.read, 0);
	return {
		reading: still.length === 0 ? null : read / Math.max(1, total),
		unheard: readings.some(({ failure, report }) => failure === null && report === null),
	};
}
