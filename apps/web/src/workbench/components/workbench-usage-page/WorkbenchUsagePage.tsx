import { useMemoizedFn } from '@orchbee/foundation/react';
import { usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { WorkbenchLimits, WorkbenchLimitsSnapshot } from '../../types/workbench-limits';
import type { UsageChartLook, UsagePageSource } from '../../types/workbench-usage-page';
import { subscribeToNothing } from '../../utils/subscribeToNothing';
import { PageMessage } from '../page-message/PageMessage';
import { AccountLimitsTable } from './components/account-limits-table/AccountLimitsTable';
import { MachineSwitch } from './components/machine-switch/MachineSwitch';
import { PageNotices } from './components/page-notices/PageNotices';
import { ShareDialog } from './components/share-dialog/ShareDialog';
import { UsageBar } from './components/usage-bar/UsageBar';
import { UsageBreakdown } from './components/usage-breakdown/UsageBreakdown';
import { UsageFigure } from './components/usage-figure/UsageFigure';
import { useNow } from './hooks/useNow';
import { useShownUsage } from './hooks/useShownUsage';
import { toldLines, untoldLines } from './model/account-lines';
import { pressingParts } from './model/account-parts';
import { accountsOn } from './model/accountsOn';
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
import { usedMachines } from './model/usedMachines';
import { memberName } from './utils/memberName';
import { saysAnything } from './utils/usage-lists';
import { usageNotes } from './utils/usageNotes';
import styles from './WorkbenchUsagePage.module.css';

export interface WorkbenchUsagePageProps extends UsageChartLook {
	/** Whether the person can see the page: its Panel shows it, in a window that is not out of sight. */
	readonly inSight: boolean;
	/** What the accounts may still use; absent where the person does not have Orchbee show it. */
	readonly limits: WorkbenchLimits | undefined;
	readonly source: UsagePageSource;
}

/** What the number can be divided by, what most people look for first. */
const SPLITS: readonly UsageSplit[] = [
	'agent',
	'model',
	'project',
	'conversation',
	'machine',
	'writer',
	'kind',
	'worktree',
	'speed',
	'account',
];
/** From this share of one Agent on, a division by Agent says nothing. */
const NEARLY_ALL = 0.9;
const NO_MACHINES: ReadonlySet<string> = new Set();
const NOTHING_ASKED: WorkbenchLimitsSnapshot['asked'] = new Map();

/**
 * The page of what the Agents used and what their providers still allow them: five numbers, how the
 * chosen one went, and where it came from. A press on a row narrows everything else to it.
 */
export function WorkbenchUsagePage({
	chart,
	inSight,
	limits,
	onChart,
	source,
}: WorkbenchUsagePageProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const model = UsagePageModel.of(source);
	const { reports, titles } = model;
	const choice = React.useSyncExternalStore(model.subscribe, model.getSnapshot);
	const readings = React.useSyncExternalStore(reports.subscribe, reports.getSnapshot);
	const named = React.useSyncExternalStore(titles.subscribe, titles.getSnapshot);
	const allowed = React.useSyncExternalStore(
		limits?.subscribe ?? subscribeToNothing,
		() => limits?.getSnapshot() ?? null,
	);
	const limited = allowed?.machines;
	const now = useNow(inSight);
	const [sharing, setSharing] = React.useState(false);
	const list = React.useRef<HTMLDivElement>(null);
	const [held, setHeld] = React.useState(0);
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
	const empty = table.size === 0;
	const moment = React.useMemo<UsageMoment>(() => {
		const minute = minuteOnClock(now);
		const times = { fineFrom: table.fineFrom, first: table.minute[0] ?? minute, now: minute };
		// The answer to a press on refresh is there before the next report.
		const accounts = limited === undefined ? [] : usageAccounts([...sources, ...limited], now);
		// What is not read yet is not what an account used.
		return { ...times, accounts: complete ? estimatedAccounts(accounts, table, times) : accounts };
	}, [complete, limited, now, sources, table]);
	const { accounts, now: minute } = moment;
	const { metric } = choice;
	const telling = React.useMemo(() => {
		const recent = { from: minute - 30 * MINUTES_A_DAY, to: minute + 1 };
		const amounts = [...tokensByMember(table, 'agent', recent).values()];
		const all = amounts.reduce((sum, amount) => sum + amount, 0);
		return amounts.some((amount) => amount > all * NEARLY_ALL) ? 'model' : 'agent';
	}, [minute, table]);
	const order = source.machineOrder().join('\n');
	const machines = React.useMemo(
		() => usedMachines(readings, table, order.split('\n'), minute),
		[minute, order, readings, table],
	);
	const own = choice.own ?? telling;
	// All that one account did was done by one Agent.
	const alone = choice.time.kind === 'cycle';
	const split = choice.split ?? (alone ? 'model' : own);
	React.useEffect(() => {
		if (complete && !empty) model.settle(telling);
	}, [complete, empty, model, telling]);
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
	const { account, chosen, filters, span, time } = shown;
	const reached = (account?.long ?? account?.short)?.reached;
	const ends = React.useMemo(() => reached?.map(({ to }) => to) ?? [], [reached]);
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

	// What the page opens with stands first.
	const splits = [own, ...SPLITS.filter((each) => each !== own)].filter(
		(each) => each === split || saysAnything(each, shown, table),
	);
	const switched = new Set<string>(
		machines.length > 1 ? machines.map(({ machine }) => machine) : [],
	);
	const chips = USAGE_DIMENSIONS.flatMap((dimension) =>
		[...(chosen[dimension] ?? [])].flatMap((key) => {
			// The switch of the machines says those itself.
			if (dimension === 'machine' && switched.has(key)) return [];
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
	// A cycle counts all machines of its account, and the list it was chosen in stays as it was.
	const counted = chosen.machine ?? choice.before?.filters.machine;
	const only = counted?.size === 1 ? [...counted][0] : undefined;
	const told = new Set(accounts.flatMap(({ members }) => [...members]));
	const listed = counted === undefined ? accounts : accountsOn(accounts, counted, cycle?.account);
	const lines = [
		...toldLines(pressingParts(listed), limited ?? []),
		...untoldLines(
			(limited ?? []).filter(({ machine }) => counted?.has(machine) ?? true),
			told,
		),
	];
	const priced = sources[0]?.report.priced ?? '';
	return (
		<div className={styles['root']} data-slot='workbench-usage-page'>
			<div
				className={styles['scroll']}
				onScroll={({ currentTarget }) => {
					currentTarget.toggleAttribute('data-scrolled', currentTarget.scrollTop >= 1);
				}}
			>
				<UsageBar
					account={account}
					chart={chart}
					chips={chips}
					complete={complete}
					filters={filters}
					machines={
						switched.size === 0 ? null : (
							<MachineSwitch
								chosen={chosen.machine ?? NO_MACHINES}
								machineName={source.machineName}
								machines={machines}
								onChoose={(machine) =>
									machine === null ? model.widen('machine') : model.only('machine', machine)
								}
							/>
						)
					}
					moment={moment}
					reading={reading}
					shareButton={shareButton}
					span={span}
					table={table}
					time={time}
					onChart={onChart}
					onLeave={() => model.leave()}
					onPick={(picked) => model.pick(picked)}
					onShare={() => setSharing(true)}
					onShow={(next) => model.show(next)}
				/>
				<div className={styles['page']}>
					<UsageFigure
						form={chart.form}
						limits={ends}
						metric={metric}
						moment={moment}
						notes={notes}
						partial={!complete}
						priced={intl.formatMessage(usagePageMessages.aboutPrice, {
							date: intl.formatDate(priced, { dateStyle: 'long', timeZone: 'UTC' }),
						})}
						shown={shown}
						sumsOf={(stretch) => usageSums(table, stretch, filters)}
						onChoose={(next) => model.count(next)}
						onLeave={choice.before === null ? null : () => model.leave()}
						onPick={(picked) => model.pick(picked)}
					/>
					<div
						ref={list}
						className={styles['list']}
						style={
							{
								'--ob-comp-usage-list-held': `${cycle === null ? 0 : held}px`,
							} satisfies React.CSSProperties
						}
					>
						<UsageBreakdown
							metric={metric}
							nameOf={nameOf}
							open={chart.breakdowns}
							shown={shown}
							split={split}
							splits={splits}
							table={table}
							onChoose={(next) => model.count(next)}
							onDivide={(next) => model.divide(next)}
							onOpen={(breakdowns) => onChart({ ...chart, breakdowns })}
							onShown={wantTitles}
							onToggle={(dimension, key) => model.toggle(dimension, key)}
						/>
					</div>
					<AccountLimitsTable
						asked={allowed?.asked ?? NOTHING_ASKED}
						inSight={inSight}
						lines={lines}
						// The machine that is counted alone needs no name beside each of its accounts.
						machineMark={(machine) => (machine === only ? null : source.machineMark(machine))}
						now={minute}
						shown={cycle}
						onAsk={({ account: asked, machine }) => void limits?.ask(machine, asked)}
						onShow={({ account: key, window }) => {
							// What was pressed stays under the pointer, however short the list above it gets.
							setHeld(list.current?.offsetHeight ?? 0);
							if (cycle?.account === key && cycle.window === window) model.leave();
							else model.show({ account: key, back: 0, kind: 'cycle', window });
						}}
					/>
					{notes.below.length === 0 ? null : (
						<p className={styles['notes']}>{notes.below.join(' ')}</p>
					)}
				</div>
			</div>
			<PageNotices machineName={source.machineName} readings={readings} />
			<ShareDialog
				chart={chart}
				choice={{ ...choice, own, split }}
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
