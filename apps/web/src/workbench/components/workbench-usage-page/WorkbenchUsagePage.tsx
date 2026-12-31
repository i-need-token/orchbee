import { useMemoizedFn } from '@orchbee/foundation/react';
import { usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { UsageChartLook, UsagePageSource } from '../../types/workbench-usage-page';
import { PageMessage } from '../page-message/PageMessage';
import { AboutNumbers } from './components/about-numbers/AboutNumbers';
import { ChartHead } from './components/chart-head/ChartHead';
import { DimensionList } from './components/dimension-list/DimensionList';
import { KindList } from './components/kind-list/KindList';
import { MetricTiles } from './components/metric-tiles/MetricTiles';
import { MoreBreakdowns } from './components/more-breakdowns/MoreBreakdowns';
import { PageNotices } from './components/page-notices/PageNotices';
import { QuotaList } from './components/quota-list/QuotaList';
import { ShareDialog } from './components/share-dialog/ShareDialog';
import { TimeBar } from './components/time-bar/TimeBar';
import { ToolbarEnd } from './components/toolbar-end/ToolbarEnd';
import { TrendChart } from './components/trend-chart/TrendChart';
import { useNow } from './hooks/useNow';
import { useShownUsage } from './hooks/useShownUsage';
import { accountTokens } from './model/accountTokens';
import { estimatedAccounts } from './model/estimatedAccounts';
import { usageAccounts } from './model/usageAccounts';
import { minuteOnClock } from './model/usage-clock';
import type { UsageMoment } from './model/usage-range';
import { addsUp } from './model/usage-series';
import {
	USAGE_DIMENSIONS,
	type UsageDimension,
	type UsageMember,
	usageTable,
} from './model/usage-table';
import { type UsageSplit, usageSums } from './model/usage-view';
import { UsagePageModel } from './model/UsagePageModel';
import type { MachineReading } from './model/UsageReports';
import { memberName } from './utils/memberName';
import { formatShare } from './utils/usage-format';
import { listTitle, saysAnything } from './utils/usage-lists';
import { usageNotes } from './utils/usageNotes';
import styles from './WorkbenchUsagePage.module.css';

export interface WorkbenchUsagePageProps extends UsageChartLook {
	/** Whether the person can see the page: its Panel shows it, in a window that is not out of sight. */
	readonly inSight: boolean;
	/** Whether the person has Orchbee show what their accounts may still use. */
	readonly limitsShown: boolean;
	readonly source: UsagePageSource;
}

/** What people narrow the page to most, which stands beside the chart where there is room. */
const LISTS_BESIDE = ['agent', 'machine', 'model'] as const;
/** What most people seldom look at, which one line holds until they open it. */
const LISTS_BELOW = [
	'project',
	'conversation',
	'worktree',
	'kind',
	'writer',
	'speed',
	'account',
] as const;

/** The Agents that show their limits in the terminal and keep no record of them. */
const UNKNOWN_LIMITS = ['claude-code', 'antigravity'] as const;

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
	const tokens = React.useMemo(
		() => accountTokens(table, accounts, moment),
		[accounts, moment, table],
	);
	const { metric } = choice;
	const shown = useShownUsage(table, choice, choice.split, moment, complete);

	const nameOf = React.useMemo(
		() =>
			(dimension: UsageDimension, member: UsageMember): string =>
				memberName(intl, dimension, member, source.machineName, named),
		[intl, named, source],
	);
	const wantTitles = useMemoizedFn((keys: readonly string[]) => {
		const wanted = new Set(keys);
		titles.want(table.members.conversation.filter(({ key }) => wanted.has(key)));
	});
	React.useEffect(() => titles.retry(), [sources, titles]);
	const empty = table.size === 0;
	const { account, chosen, filters, span, time, view } = shown;
	const reached = (account?.long ?? account?.short)?.reached;
	const limits = React.useMemo(() => reached?.map(({ to }) => to) ?? [], [reached]);
	// A picture lasts, so it waits for all records and for the machines that have not answered yet.
	const onShare = empty || !complete ? null : () => setSharing(true);
	const toolbar = (
		<TimeBar
			account={account}
			filters={filters}
			moment={moment}
			span={span}
			table={table}
			time={time}
			onLeave={() => model.leave()}
			onPick={(picked) => model.pick(picked)}
			onShow={(next) => model.show(next)}
		>
			<ToolbarEnd
				chosen={USAGE_DIMENSIONS.flatMap((dimension) =>
					[...(chosen[dimension] ?? [])].map((key) => {
						const member = table.members[dimension].find((other) => other.key === key);
						return nameOf(dimension, member ?? { key, name: key });
					}),
				)}
				reading={
					reading === null || empty
						? null
						: intl.formatMessage(usagePageMessages.reading, { share: formatShare(intl, reading) })
				}
				shareButton={shareButton}
				onClear={() => model.widen()}
				onShare={onShare}
			/>
		</TimeBar>
	);

	if (empty) {
		const waiting = !complete || readings.length === 0;
		return (
			<div className={styles['root']} data-slot='workbench-usage-page'>
				{toolbar}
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

	const told = (split: UsageSplit): boolean => saysAnything(split, metric, shown, table);
	const list = (dimension: UsageDimension, quiet: boolean): React.ReactNode => (
		<DimensionList
			key={dimension}
			dimension={dimension}
			metric={metric}
			nameOf={nameOf}
			quiet={quiet}
			shown={shown}
			table={table}
			onDivide={(next) => model.divide(next)}
			onShown={dimension === 'conversation' ? wantTitles : undefined}
			onToggle={(narrowed, key) => model.toggle(narrowed, key)}
			onWiden={(widened) => model.widen(widened)}
		/>
	);
	const below = LISTS_BELOW.filter(told);
	// What divides the chart or narrows the page stays in sight, whatever the person folded.
	const held = below.some(
		(split) =>
			(split === choice.split && addsUp(split, metric)) ||
			(split !== 'kind' && chosen[split] !== undefined),
	);
	const notes = usageNotes(intl, shown, table, moment, complete, nameOf);
	const cycle = time.kind === 'cycle' && time.back === 0 ? time : null;
	return (
		<div className={styles['root']} data-slot='workbench-usage-page'>
			{toolbar}
			<div className={styles['scroll']}>
				<div className={styles['page']}>
					<MetricTiles
						before={shown.before?.sums ?? null}
						metric={metric}
						notes={notes}
						partial={!complete}
						span={view.span}
						total={view.total}
						onChoose={(next) => model.count(next)}
					/>
					<div className={styles['figures']}>
						<ChartHead chart={chart} nameOf={nameOf} series={shown.series} onChart={onChart} />
						<TrendChart
							form={chart.form}
							limits={limits}
							metric={metric}
							nameOf={nameOf}
							now={minute}
							partial={!complete}
							series={shown.series}
							sumsOf={(stretch) => usageSums(table, stretch, filters)}
							view={view}
							onLeave={choice.before === null ? null : () => model.leave()}
							onPick={(picked) => model.pick(picked)}
						/>
						{notes.below.length === 0 ? null : (
							<p className={styles['notes']}>{notes.below.join(' ')}</p>
						)}
					</div>
					<div className={styles['beside']}>
						{LISTS_BESIDE.filter(told).map((dimension) => list(dimension, false))}
					</div>
					<div className={styles['below']}>
						<QuotaList
							accounts={accounts}
							machineMark={source.machineMark}
							now={minute}
							shown={cycle}
							tokens={tokens}
							unknown={UNKNOWN_LIMITS.filter(
								(agent) =>
									limitsShown &&
									table.members.agent.some(({ key }) => key === agent) &&
									!accounts.some((known) => known.agent === agent),
							).map((agent) => nameOf('agent', { key: agent, name: agent }))}
							onShow={({ account: key, window }) => {
								if (cycle?.account === key && cycle.window === window) model.leave();
								else model.show({ account: key, back: 0, kind: 'cycle', window });
							}}
						/>
						{below.length === 0 ? null : (
							<MoreBreakdowns
								held={held}
								open={chart.breakdowns}
								titles={below.map((split) => intl.formatMessage(listTitle(split, metric)))}
								onOpen={(breakdowns) => onChart({ ...chart, breakdowns })}
							>
								<div className={styles['lists']}>
									{below.map((split) =>
										split === 'kind' ? (
											<KindList
												key={split}
												metric={metric}
												shown={shown}
												onDivide={(next) => model.divide(next)}
											/>
										) : (
											list(split, true)
										),
									)}
								</div>
							</MoreBreakdowns>
						)}
						<AboutNumbers priced={sources[0]?.report.priced ?? ''} />
					</div>
				</div>
			</div>
			<PageNotices machineName={source.machineName} readings={readings} />
			<ShareDialog
				chart={chart}
				choice={choice}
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
