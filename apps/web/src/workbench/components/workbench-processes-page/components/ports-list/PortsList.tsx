import { useMemoizedFn } from '@orchbee/foundation/react';
import { processesPageMessages, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import * as React from 'react';

import type { VirtualTreeRow, VirtualTreeRowState } from '../../../../../virtual-tree';
import type { WorkbenchRunningClock } from '../../../../model/WorkbenchRunningClock';
import { processActivityKey } from '../../../../processes-page/activity-keys';
import type { WorkbenchWorkspaceMachineMark } from '../../../../types/workbench-other-machines';
import type {
	WorkbenchPortHolder,
	WorkbenchPortsReport,
} from '../../../../types/workbench-processes';
import type { WorkbenchProcessesPageHost } from '../../../../types/workbench-processes-page';
import { usePageRowMenu } from '../../hooks/usePageRowMenu';
import { useRowHeight } from '../../hooks/useRowHeight';
import { filteredPort, readPageFilter } from '../../model/page-filter';
import type { PageMachines } from '../../model/page-machines';
import type { PageTerminal } from '../../model/pageTerminals';
import { portCommands } from '../../model/portCommands';
import { portRows, portRowsOf, type PortsItem } from '../../model/port-rows';
import type { ProcessesPageModel } from '../../model/ProcessesPageModel';
import { forwardedText, notesByRow, portNotes } from '../../model/row-notes';
import { PageGroupRow } from '../page-group-row/PageGroupRow';
import { PageList } from '../page-list/PageList';
import { PageMessage } from '../../../page-message/PageMessage';
import type { RowTools } from '../row-end/RowEnd';
import { RunningTime } from '../running-time/RunningTime';
import { PortRow } from './components/port-row/PortRow';

/** What each holder's port is for; a program outside the terminals says its command instead. */
const HOLDER_KINDS: Readonly<
	Record<
		WorkbenchPortHolder['kind'],
		(typeof processesPageMessages)[keyof typeof processesPageMessages] | null
	>
> = {
	agent: processesPageMessages.othersAgent,
	browser: processesPageMessages.othersBrowser,
	debugger: processesPageMessages.othersDebugger,
	orchbee: processesPageMessages.othersOrchbee,
	outside: null,
	private: processesPageMessages.othersPrivate,
};

/** What the sidebar says of a Workspace whose machine is out of reach. */
function awayWord({
	blocked,
}: WorkbenchWorkspaceMachineMark): (typeof workbenchMessages)[
	| 'workspaceMachineBlocked'
	| 'workspaceMachineDisconnected'] {
	return blocked
		? workbenchMessages.workspaceMachineBlocked
		: workbenchMessages.workspaceMachineDisconnected;
}

function ignoreMenu(): void {
	// The ports keep their places: they are sorted by what never changes.
}

/** A wide page writes every row in one line. */
function neverTwoLines(): boolean {
	return false;
}

/** On a narrow page, which writes a port's terminal below its program. */
function hasTerminal(item: PortsItem): boolean {
	return 'terminal' in item && item.terminal !== null;
}

interface PortsListProps {
	readonly clock: WorkbenchRunningClock;
	/** What the filter's field holds. */
	readonly filter: string;
	readonly host: WorkbenchProcessesPageHost;
	readonly machines: PageMachines;
	readonly model: ProcessesPageModel;
	readonly narrow: boolean;
	readonly report: WorkbenchPortsReport;
	readonly terminals: ReadonlyMap<string, PageTerminal>;
	readonly treeReference: React.RefObject<HTMLDivElement | null>;
	/** The Workspace the page is in, whose services come first. */
	readonly workspaceId: string | null;
}

/**
 * The services the Session's terminals run, each under its Workspace. A press opens one; the rest of
 * what it does stands in its menu and under the pointer. What else holds a port is folded away below,
 * unless the filter finds it.
 */
export function PortsList({
	clock,
	filter,
	host,
	machines,
	model,
	narrow,
	report,
	terminals,
	treeReference,
	workspaceId,
}: PortsListProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { activity, commands, platform } = host;
	const asked = React.useMemo(() => readPageFilter(filter), [filter]);
	const rows = React.useMemo(
		() => portRows({ filter: asked, machines, report, terminals, workspaceId }),
		[asked, machines, report, terminals, workspaceId],
	);
	const filtered = asked !== null;
	React.useLayoutEffect(() => model.ports.show(rows, filtered), [filtered, model, rows]);
	const activities = React.useSyncExternalStore(activity.subscribe, activity.getSnapshot);
	React.useEffect(
		() =>
			activity.follow(
				'stop',
				report.services.map(({ machine, process }) => ({ ...process, machine })),
			),
		[activity, report],
	);
	const notes = React.useMemo(() => {
		const input = { activities, intl, machines };
		return notesByRow(rows, portRowsOf, (item) => portNotes(item, input));
	}, [activities, intl, machines, rows]);
	const rowHeight = useRowHeight(notes, narrow ? hasTerminal : neverTwoLines);
	const menu = usePageRowMenu<PortsItem>(treeReference, (item) =>
		portCommands(item, commands, intl),
	);
	const { entriesOf, finalFocus } = menu;
	const goTo = useMemoizedFn((terminal: PageTerminal) => commands.goToTerminal(terminal));
	const renderRow = React.useMemo(
		() =>
			(
				{ collapsed, element: item }: VirtualTreeRow<string, PortsItem>,
				{ focused, hovered }: VirtualTreeRowState,
			): React.ReactNode => {
				switch (item.kind) {
					case 'root':
						return null;
					case 'workspace':
						return (
							<PageGroupRow
								away={
									item.mark?.disconnected === true ? intl.formatMessage(awayWord(item.mark)) : null
								}
								count={collapsed ? item.rows.length : null}
								mark={item.mark}
								name={item.name}
								workspaceId={item.workspaceId}
							/>
						);
					case 'forwards':
						return (
							<PageGroupRow
								quiet
								count={collapsed ? item.rows.length : null}
								mark={null}
								name={intl.formatMessage(processesPageMessages.forwardedSection)}
							/>
						);
					case 'holders':
						return (
							<PageGroupRow
								quiet
								count={null}
								mark={null}
								name={intl.formatMessage(processesPageMessages.others)}
							/>
						);
					default:
				}
				const said = notes.get(item.key) ?? [];
				const tools: RowTools = {
					active: hovered || focused,
					inline: () => portCommands(item, commands, intl).inline,
					menu: {
						entries: () => entriesOf(item),
						finalFocus,
						onOpenChange: ignoreMenu,
					},
				};
				switch (item.kind) {
					case 'forward':
						return (
							<PortRow
								key={item.key}
								detail={forwardedText(item.forward, intl)}
								end={null}
								mark={item.mark}
								narrow={narrow}
								notes={said}
								opens={false}
								port={item.forward.port}
								program={null}
								quiet={false}
								stale={false}
								status={null}
								terminal={null}
								tools={tools}
								onGo={goTo}
							/>
						);
					case 'holder': {
						const { kind, pid, port, program } = item.holder;
						const purpose = HOLDER_KINDS[kind];
						return (
							<PortRow
								key={item.key}
								quiet
								detail={purpose === null ? item.command : intl.formatMessage(purpose)}
								end={
									pid === null
										? null
										: intl.formatMessage(processesPageMessages.processIdentifier, {
												pid: String(pid),
											})
								}
								mark={item.mark}
								narrow={narrow}
								notes={said}
								opens={false}
								port={port}
								program={program ?? intl.formatMessage(processesPageMessages.othersUnnamed)}
								stale={item.stale}
								status={null}
								terminal={item.terminal}
								tools={item.terminal === null ? null : tools}
								onGo={goTo}
							/>
						);
					}
					case 'service': {
						const { machine, port, process, program, startedAt } = item.service;
						const stopping =
							activities.get(processActivityKey({ ...process, machine }))?.kind === 'pending';
						return (
							<PortRow
								key={item.key}
								detail={item.command}
								end={item.stale ? null : <RunningTime clock={clock} startedAt={startedAt} />}
								mark={item.mark}
								narrow={narrow}
								notes={said}
								opens={!item.stale && !stopping}
								port={port}
								program={program}
								quiet={false}
								stale={item.stale}
								status={stopping ? intl.formatMessage(processesPageMessages.stopping) : null}
								terminal={item.terminal}
								tools={tools}
								onGo={goTo}
							/>
						);
					}
				}
			},
		[activities, clock, commands, entriesOf, finalFocus, goTo, intl, narrow, notes],
	);
	const port = filteredPort(asked);
	const nothingFound = filtered && rows.length === 0;
	const nothingServed = !filtered && report.services.length === 0;
	let message: React.ReactNode = null;
	if (nothingServed) {
		message = (
			<PageMessage
				detail={intl.formatMessage(processesPageMessages.emptyPortsDetail)}
				text={intl.formatMessage(processesPageMessages.emptyPorts)}
			/>
		);
	} else if (nothingFound && report.others !== undefined) {
		message = (
			<PageMessage
				action={{
					label: intl.formatMessage(processesPageMessages.filterClear),
					onPress: () => {
						model.filter('ports', '');
						treeReference.current?.focus({ preventScroll: true });
					},
				}}
				text={
					port === null
						? intl.formatMessage(processesPageMessages.filterNone, { filter: filter.trim() })
						: intl.formatMessage(processesPageMessages.filterPortUnused, { port: String(port) })
				}
			/>
		);
	}
	return (
		<>
			{message}
			<PageList
				label={intl.formatMessage(processesPageMessages.categoryPorts)}
				menu={menu}
				platform={platform}
				renderRow={renderRow}
				rowHeight={rowHeight}
				tree={model.ports.tree(filtered)}
				treeReference={treeReference}
				onMenuOpenChange={ignoreMenu}
				onOpen={({ middleClick, row: { element: item } }) => {
					if (item.kind !== 'service' || middleClick) return;
					const { machine, port: served, process } = item.service;
					const open = commands.service('open', { ...process, machine, port: served });
					if (open !== null && !open.disabled) open.run('pointer');
				}}
			/>
		</>
	);
}
