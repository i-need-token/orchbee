import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import * as React from 'react';

import type {
	WorkbenchActionMenuCommand,
	WorkbenchActionMenuEntry,
} from '../types/workbench-action-menu';
import type {
	WorkbenchMachineChoice,
	WorkbenchMachineLevel,
	WorkbenchMachineMenu,
} from '../types/workbench-machine-menu';
import type {
	WorkbenchMachinePlacement,
	WorkbenchMachinePlacementRow,
	WorkbenchOtherMachines,
} from '../types/workbench-other-machines';
import { subscribeToNothing } from '../utils/subscribeToNothing';

/** Past this many saved machines, Change machine's list leads with a query. */
const LISTED_MACHINES = 8;

interface UseWorkbenchMachineMenuOptions {
	/** Runs the change a row asks for; a row of the machine the level runs on asks for none. */
	readonly choose: (choice: WorkbenchMachineChoice) => void;
	/** Whether the Session changes a level's machine, as its handshake says. */
	readonly offered: boolean;
	readonly onManageMachines: (() => void) | undefined;
	readonly otherMachines: WorkbenchOtherMachines | undefined;
}

/**
 * Change machine ▸ at every level where remote nodes run, as the TUI lists it: the heading says
 * where a Workspace's or a Tab's new terminals open, or where a terminal or a web page runs, and names the columns
 * over This computer and every saved machine, each with what it has free and how many of the
 * Session's terminals run there, or its state word. The level's own machine carries the check, and
 * choosing it changes nothing. The order is taken once, when the list opens, so a row never moves
 * under the pointer, and only an open list reads what the machines have free. Past eight saved
 * machines the list leads with a query. A Workspace in a linked worktree keeps its machine, and its
 * row says why.
 */
export function useWorkbenchMachineMenu({
	choose,
	offered,
	onManageMachines,
	otherMachines,
}: UseWorkbenchMachineMenuOptions): WorkbenchMachineMenu | undefined {
	const intl = useOrchbeeIntl();
	const read = (): WorkbenchMachinePlacement | null =>
		otherMachines?.getSnapshot().placement ?? null;
	const placement = React.useSyncExternalStore(
		otherMachines?.subscribe ?? subscribeToNothing,
		read,
		read,
	);
	// The order of the list open now, as it opened; one list is open at a time, and a closed one
	// takes the host's order when it opens again.
	const listOrder = React.useRef<readonly string[] | null>(null);
	const chooseRow = useMemoizedFn(choose);
	const manage = useMemoizedFn(() => onManageMachines?.());
	const managed = onManageMachines !== undefined;
	return React.useMemo(() => {
		if (!offered || placement === null || otherMachines === undefined) return undefined;
		const { labels, levels } = placement;
		const place = (row: WorkbenchMachinePlacementRow): number => {
			const order = listOrder.current;
			if (order === null) return 0;
			const index = order.indexOf(row.machine);
			return index === -1 ? order.length : index;
		};
		const columns = [labels.cpu, labels.memory, labels.disk, labels.terminals];
		// A row of a machine that can take a terminal reads what it has free and how many terminals
		// run there; its accessible name says them in words, which its columns' names say on screen.
		const ended = (
			row: WorkbenchMachinePlacementRow,
		): Pick<WorkbenchActionMenuCommand, 'accessibleLabel' | 'cells'> => {
			const { end } = row;
			if (end.kind === 'state') {
				return {
					accessibleLabel: `${row.name} · ${end.word}`,
					cells: { kind: 'word', text: end.word },
				};
			}
			const count = levels.counts[row.machine] ?? 0;
			const terminals = intl.formatMessage(workbenchMessages.machineTerminals, { count });
			return {
				accessibleLabel: `${row.name} · ${end.long} · ${terminals}`,
				cells: {
					figures: [...end.figures, { low: false, text: intl.formatNumber(count) }],
					kind: 'figures',
				},
			};
		};
		const machineOf = (level: WorkbenchMachineLevel): string | undefined => {
			switch (level.kind) {
				case 'workspace':
					return levels.workspaces[level.workspaceId];
				case 'tab':
					return levels.tabs[level.tabId];
				case 'terminal':
					return levels.terminals[level.presentationId];
				case 'page':
					return level.machine;
			}
		};
		return (level: WorkbenchMachineLevel): WorkbenchActionMenuEntry | undefined => {
			const current = machineOf(level);
			if (current === undefined) return undefined;
			if (level.kind === 'workspace' && level.worktree) {
				return {
					detail: labels.worktree,
					disabled: true,
					icon: 'machine',
					id: 'change-machine',
					kind: 'command',
					label: labels.title,
					onSelect: () => undefined,
				};
			}
			const rows = [...placement.rows].sort((left, right) => place(left) - place(right));
			const command = (row: WorkbenchMachinePlacementRow): WorkbenchActionMenuCommand => ({
				...ended(row),
				icon: row.machine === current ? 'check' : 'machine',
				id: `machine-${row.machine}`,
				kind: 'command',
				label: row.name,
				onSelect: () => {
					if (row.machine !== current) chooseRow({ level, machine: row.machine, name: row.name });
				},
			});
			const manageRows: WorkbenchActionMenuCommand[] = managed
				? [
						{
							icon: 'settings',
							id: 'manage-machines',
							kind: 'command',
							label: labels.manage,
							onSelect: manage,
						},
					]
				: [];
			const opened = (open: boolean): void => {
				listOrder.current = open ? rows.map((row) => row.machine) : null;
				otherMachines.watchCapacity(open);
			};
			const heading =
				level.kind === 'terminal' || level.kind === 'page' ? labels.runsOn : labels.newTerminals;
			if (rows.length - 1 > LISTED_MACHINES) {
				return {
					emptyLabel: () => labels.noMatch,
					groups: (query) => [
						{
							columns,
							commands: rows.filter((row) => matches(row, query)).map(command),
							id: 'machines',
							label: heading,
						},
						{ commands: manageRows, id: 'manage' },
					],
					icon: 'machine',
					id: 'change-machine',
					kind: 'search-submenu',
					label: labels.title,
					onOpenChange: opened,
					searchLabel: labels.find,
				};
			}
			return {
				groups: [
					{ columns, commands: rows.map(command), id: 'machines', label: heading },
					...(manageRows.length === 0 ? [] : [{ commands: manageRows, id: 'manage' }]),
				],
				icon: 'machine',
				id: 'change-machine',
				kind: 'submenu',
				label: labels.title,
				onOpenChange: opened,
			};
		};
	}, [chooseRow, intl, manage, managed, offered, otherMachines, placement]);
}

/** Whether `query` names `row`: any part of its name or address, without regard to case. */
function matches(row: WorkbenchMachinePlacementRow, query: string): boolean {
	const wanted = query.trim().toLowerCase();
	return (
		wanted === '' ||
		row.name.toLowerCase().includes(wanted) ||
		(row.address?.toLowerCase().includes(wanted) ?? false)
	);
}
