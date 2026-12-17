import type { WorkbenchActionMenuEntry } from '../../types/workbench-action-menu';

/** A Change machine entry as the whole of a menu, as a button of the page opens it. */
interface WebPageMachineMenu {
	readonly entries: readonly WorkbenchActionMenuEntry[];
	readonly label: string;
	readonly onOpenChange: ((open: boolean) => void) | undefined;
}

/** The page's Change machine as a menu of its own; null without one, or for an entry that is no list. */
export function webPageMachineMenu(
	entry: WorkbenchActionMenuEntry | undefined,
): WebPageMachineMenu | null {
	switch (entry?.kind) {
		case 'submenu':
			return {
				entries: entry.groups.flatMap((group, index): WorkbenchActionMenuEntry[] => [
					...(index === 0 ? [] : [{ id: `${group.id}-separator`, kind: 'separator' } as const]),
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
		default:
			return null;
	}
}
