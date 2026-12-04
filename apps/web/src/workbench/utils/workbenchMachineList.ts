import type { WorkbenchActionMenuEntry } from '../types/workbench-action-menu';

/** A level's Change machine list as the whole of a menu that a mark or a button opens. */
interface WorkbenchMachineList {
	readonly entries: readonly WorkbenchActionMenuEntry[];
	readonly label: string;
	readonly onOpenChange: ((open: boolean) => void) | undefined;
}

/**
 * The list a level's Change machine entry opens as a submenu, laid out as a menu of its own;
 * undefined for an entry that opens no list.
 */
export function workbenchMachineList(
	entry: WorkbenchActionMenuEntry,
): WorkbenchMachineList | undefined {
	switch (entry.kind) {
		case 'submenu':
			return {
				// A line parts the groups, as it does in the submenu.
				entries: entry.groups.flatMap((group, index): WorkbenchActionMenuEntry[] => [
					...(index === 0 ? [] : [{ id: `${group.id}-separator`, kind: 'separator' as const }]),
					{ ...group, kind: 'group' },
				]),
				label: entry.label,
				onOpenChange: entry.onOpenChange,
			};
		case 'search-submenu':
			return {
				entries: [
					{
						emptyLabel: entry.emptyLabel,
						groups: entry.groups,
						id: entry.id,
						kind: 'catalog',
						searchLabel: entry.searchLabel,
					},
				],
				label: entry.label,
				onOpenChange: entry.onOpenChange,
			};
		// A Workspace in a linked worktree keeps its machine, and its one row says why.
		case 'command':
			return { entries: [entry], label: entry.label, onOpenChange: undefined };
		case 'catalog':
		case 'group':
		case 'separator':
			return undefined;
	}
}
