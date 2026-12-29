import { useMemoizedFn } from '@orchbee/foundation/react';
import { processesPageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import { usePageInSight } from '../../hooks/usePageInSight';
import { WorkbenchRunningClock } from '../../model/WorkbenchRunningClock';
import type { WorkbenchProcessesView } from '../../types/workbench-processes';
import type { WorkbenchProcessesPageHost } from '../../types/workbench-processes-page';
import { subscribeToNothing } from '../../utils/subscribeToNothing';
import { LateNotice } from './components/late-notice/LateNotice';
import { PageNotices } from './components/page-notices/PageNotices';
import { PageToolbar } from './components/page-toolbar/PageToolbar';
import { PortsList } from './components/ports-list/PortsList';
import { ProcessesList } from './components/processes-list/ProcessesList';
import { useNarrowPage } from './hooks/useNarrowPage';
import { useShownReport } from './hooks/useShownReport';
import { pageMachines } from './model/page-machines';
import { pageTerminals } from './model/pageTerminals';
import { ProcessesPageModel } from './model/ProcessesPageModel';
import styles from './WorkbenchProcessesPage.module.css';

/** How often the page's running times move on. */
const RUNNING_TIME_TICK_MILLISECONDS = 1_000;

export interface WorkbenchProcessesPageProps {
	/** Whether the page takes the keyboard, as the focused Panel's content of the shown Tab does. */
	readonly autoFocus: boolean;
	readonly contentId: string;
	readonly host: WorkbenchProcessesPageHost;
	/** Whether the Panel shows its Tab, which a Tab being replaced does not. */
	readonly shown: boolean;
	readonly view: WorkbenchProcessesView;
}

/**
 * The page of ports and processes: what runs in the Session's terminals on every machine, as services
 * by the port they serve or as processes by what they use. It reads only while the person can see it.
 */
export function WorkbenchProcessesPage({
	autoFocus,
	contentId,
	host,
	shown,
	view,
}: WorkbenchProcessesPageProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const rootReference = React.useRef<HTMLDivElement>(null);
	const treeReference = React.useRef<HTMLDivElement>(null);
	const { bindFocus, commands, otherMachines, processes } = host;
	const [model] = React.useState(() => host.modelOf(contentId, () => new ProcessesPageModel()));
	const { filters, sort } = React.useSyncExternalStore(model.subscribe, model.getSnapshot);
	const inSight = usePageInSight(shown);
	const [clock] = React.useState(() => new WorkbenchRunningClock(RUNNING_TIME_TICK_MILLISECONDS));
	React.useEffect(() => {
		clock.show(inSight);
		return () => clock.show(false);
	}, [clock, inSight]);
	const narrow = useNarrowPage(rootReference);

	const othersOpen = React.useSyncExternalStore(model.ports.subscribe, model.othersOpen);
	const ports = useShownReport(
		processes.ports({ others: othersOpen || filters.ports.trim() !== '' }),
		inSight && view === 'ports',
	);
	const processesReport = useShownReport(processes.processes, inSight && view === 'processes');
	const report = view === 'ports' ? ports : processesReport;

	const named = React.useSyncExternalStore(host.terminals.subscribe, host.terminals.getSnapshot);
	const terminals = React.useMemo(() => pageTerminals(named), [named]);
	const known = React.useSyncExternalStore(
		otherMachines?.subscribe ?? subscribeToNothing,
		() => otherMachines?.getSnapshot() ?? null,
	);
	const machines = React.useMemo(
		() => pageMachines(report?.machines ?? [], known),
		[known, report],
	);
	const listed = React.useMemo(
		() =>
			new Set<string>(
				(report?.view === 'ports' ? report.services : (report?.terminals ?? [])).map(
					({ machine }) => machine,
				),
			),
		[report],
	);

	const focus = useMemoizedFn(() =>
		// No row is chosen yet, so nothing is marked until the first key.
		(treeReference.current ?? rootReference.current)?.focus({
			focusVisible: false,
			preventScroll: true,
		}),
	);
	React.useEffect(() => bindFocus(contentId, focus), [bindFocus, contentId, focus]);
	const listShown = report !== null;
	React.useEffect(() => {
		const root = rootReference.current;
		if (!autoFocus || root === null) return;
		const { activeElement } = root.ownerDocument;
		// The keyboard that waited on the page for its first list goes on to that list.
		if (activeElement === root || !root.contains(activeElement)) focus();
	}, [autoFocus, focus, listShown]);

	let list: React.ReactNode = (
		<LateNotice
			text={intl.formatMessage(processesPageMessages.machineReading, { here: 'true', machine: '' })}
		/>
	);
	if (report?.view === 'ports') {
		list = (
			<PortsList
				clock={clock}
				filter={filters.ports}
				host={host}
				machines={machines}
				model={model}
				narrow={narrow}
				report={report}
				terminals={terminals}
				treeReference={treeReference}
				workspaceId={host.workspaceOf(contentId)}
			/>
		);
	} else if (report?.view === 'processes') {
		list = (
			<ProcessesList
				clock={clock}
				filter={filters.processes}
				host={host}
				machines={machines}
				model={model}
				narrow={narrow}
				report={report}
				sort={sort}
				terminals={terminals}
				treeReference={treeReference}
			/>
		);
	}
	return (
		<div
			className={styles['root']}
			data-slot='workbench-processes-page'
			ref={rootReference}
			tabIndex={-1}
		>
			<PageToolbar
				filter={filters[view]}
				view={view}
				onEnterList={() => {
					const rows = view === 'ports' ? model.ports : model.processes;
					rows.enter(filters[view].trim() !== '');
					treeReference.current?.focus({ preventScroll: true });
				}}
				onFilter={(text) => model.filter(view, text)}
				onTurn={(next) => {
					if (next !== view) commands.turn(contentId, next, 'button');
				}}
			/>
			{list}
			{report === null ? null : (
				<PageNotices
					connections={otherMachines?.connections}
					listed={listed}
					machines={report.machines}
					nameOf={machines.nameOf}
				/>
			)}
		</div>
	);
}
