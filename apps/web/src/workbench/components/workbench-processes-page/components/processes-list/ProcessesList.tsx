import { processesPageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { VirtualTreeRow, VirtualTreeRowState } from '../../../../../virtual-tree';
import type { WorkbenchRunningClock } from '../../../../model/WorkbenchRunningClock';
import { processActivityKey } from '../../../../processes-page/activity-keys';
import type { WorkbenchProcessesReport } from '../../../../types/workbench-processes';
import type { WorkbenchProcessesPageHost } from '../../../../types/workbench-processes-page';
import { useHeldOrder } from '../../hooks/useHeldOrder';
import { usePageRowMenu } from '../../hooks/usePageRowMenu';
import { useRowHeight } from '../../hooks/useRowHeight';
import { readPageFilter } from '../../model/page-filter';
import type { PageMachines } from '../../model/page-machines';
import type { PageTerminal } from '../../model/pageTerminals';
import { processCommands } from '../../model/processCommands';
import { processRowsOf, type ProcessesItem, type ProcessesSort } from '../../model/process-rows';
import type { ProcessesPageModel } from '../../model/ProcessesPageModel';
import { notesByRow, processNotes } from '../../model/row-notes';
import { formatMemory, formatProcessor } from '../../utils/page-figures';
import { PageList } from '../page-list/PageList';
import { PageMessage } from '../../../page-message/PageMessage';
import type { RowTools } from '../row-end/RowEnd';
import { RunningTime } from '../running-time/RunningTime';
import { ProcessRow } from './components/process-row/ProcessRow';
import { ProcessesColumns } from './components/processes-columns/ProcessesColumns';

function neverTwoLines(): boolean {
	return false;
}

interface ProcessesListProps {
	readonly clock: WorkbenchRunningClock;
	/** What the filter's field holds. */
	readonly filter: string;
	readonly host: WorkbenchProcessesPageHost;
	readonly machines: PageMachines;
	readonly model: ProcessesPageModel;
	readonly narrow: boolean;
	readonly report: WorkbenchProcessesReport;
	readonly sort: ProcessesSort;
	readonly terminals: ReadonlyMap<string, PageTerminal>;
	readonly treeReference: React.RefObject<HTMLDivElement | null>;
}

/** Every terminal of the Session with what it uses, which opens into its processes. */
export function ProcessesList({
	clock,
	filter,
	host,
	machines,
	model,
	narrow,
	report,
	sort,
	terminals,
	treeReference,
}: ProcessesListProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { activity, commands, platform } = host;
	const { held, holdOpen, touch } = useHeldOrder();
	const asked = React.useMemo(() => readPageFilter(filter), [filter]);
	const filtered = asked !== null;
	const rows = React.useMemo(
		() => model.processRows.read({ filter: asked, held, machines, report, sort, terminals }),
		[asked, held, machines, model, report, sort, terminals],
	);
	React.useLayoutEffect(() => model.processes.show(rows, filtered), [filtered, model, rows]);
	const activities = React.useSyncExternalStore(activity.subscribe, activity.getSnapshot);
	React.useEffect(
		() =>
			activity.follow(
				'end',
				report.terminals.flatMap(({ machine, processes }) =>
					processes.map(({ process }) => ({ ...process, machine })),
				),
			),
		[activity, report],
	);
	const notes = React.useMemo(() => {
		const input = { activities, intl, machines };
		return notesByRow<ProcessesItem>(rows, processRowsOf, (item) => processNotes(item, input));
	}, [activities, intl, machines, rows]);
	const rowHeight = useRowHeight<ProcessesItem>(notes, neverTwoLines);
	const menu = usePageRowMenu<ProcessesItem>(treeReference, (item) =>
		processCommands(item, commands, intl),
	);
	const { entriesOf, finalFocus } = menu;
	const renderRow = React.useMemo(
		() =>
			(
				{ element: item }: VirtualTreeRow<string, ProcessesItem>,
				{ focused, hovered }: VirtualTreeRowState,
			): React.ReactNode => {
				if (item.kind === 'root') return null;
				const tools: RowTools = {
					active: hovered || focused,
					inline: () => processCommands(item, commands, intl).inline,
					menu: {
						entries: () => entriesOf(item),
						finalFocus,
						onOpenChange: holdOpen,
					},
				};
				if (item.kind === 'terminal') {
					const { agent, name, workspaceName } = item.terminal;
					return (
						<ProcessRow
							key={item.key}
							detail={item.runs}
							end={item.stale ? null : <RunningTime clock={clock} startedAt={item.startedAt} />}
							lead={{ agent }}
							mark={item.mark}
							memory={formatMemory(intl, item.memory)}
							name={name}
							narrow={narrow}
							notes={[]}
							place={workspaceName}
							ports={[]}
							processor={formatProcessor(intl, item.processor)}
							stale={item.stale}
							status={null}
							tools={tools}
						/>
					);
				}
				const { memory, ports = [], process, processor, program, startedAt } = item.process;
				const ending =
					activities.get(processActivityKey({ ...process, machine: item.machine }))?.kind ===
					'pending';
				return (
					<ProcessRow
						key={item.key}
						detail={item.command}
						end={item.stale ? null : <RunningTime clock={clock} startedAt={startedAt} />}
						mark={null}
						memory={formatMemory(intl, memory)}
						name={program}
						narrow={narrow}
						notes={notes.get(item.key) ?? []}
						ports={ports}
						processor={formatProcessor(intl, processor)}
						stale={item.stale}
						status={ending ? intl.formatMessage(processesPageMessages.ending) : null}
						tools={tools}
					/>
				);
			},
		[activities, clock, commands, entriesOf, finalFocus, holdOpen, intl, narrow, notes],
	);
	let message: React.ReactNode = null;
	if (rows.length === 0) {
		message = filtered ? (
			<PageMessage
				action={{
					label: intl.formatMessage(processesPageMessages.filterClear),
					onPress: () => {
						model.filter('processes', '');
						treeReference.current?.focus({ preventScroll: true });
					},
				}}
				text={intl.formatMessage(processesPageMessages.filterNone, { filter: filter.trim() })}
			/>
		) : (
			<PageMessage text={intl.formatMessage(processesPageMessages.emptyProcesses)} />
		);
	}
	return (
		<>
			<ProcessesColumns narrow={narrow} sort={sort} onSort={(column) => model.sortBy(column)} />
			{message}
			<PageList
				label={intl.formatMessage(processesPageMessages.categoryProcesses)}
				menu={menu}
				platform={platform}
				renderRow={renderRow}
				rowHeight={rowHeight}
				tree={model.processes.tree(filtered)}
				treeReference={treeReference}
				onMenuOpenChange={holdOpen}
				onTouch={touch}
			/>
		</>
	);
}
