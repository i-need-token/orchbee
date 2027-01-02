import { usagePageMessages, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import * as React from 'react';

import type { WorkbenchSidebarRowEnd } from '../../workbench-layout-storage';
import type { WorkbenchActionContextMenuEntry } from '../types/workbench-action-menu';
import type { WorkbenchLimitsView } from '../types/workbench-limits';
import type { WorkbenchSidebarRowEndChoice } from '../types/workbench-sidebar-row-end';

interface UseWorkbenchSidebarMenuOptions {
	/** Does what a row is for once the menu has closed and given the keyboard back. */
	readonly afterMenu: (act: () => void) => void;
	/** Without any, the rows that start work have New Project… already. */
	readonly hasWorkspaces: boolean;
	/** The accounts' limits in the rail, where the Session's machines say them. */
	readonly limits: WorkbenchLimitsView | undefined;
	/** Whether the Session has saved a machine, whose name a row can end with. */
	readonly machinesSaved: boolean;
	/** Whether a Project can start in a folder made for it. */
	readonly newFolderAvailable: boolean;
	readonly newProject: (folder: 'existing' | 'new') => void;
	readonly rowEnd: WorkbenchSidebarRowEndChoice;
	readonly sidebarShortcutLabel: string | undefined;
	readonly sidebarToggleLabel: string;
	readonly toggleSidebar: () => void;
}

/**
 * What the menu of the Sidebar's list as a whole has after the rows that start work, which its empty
 * part opens, and so do the rail's mark and what the rail leaves empty: a Project in a folder made
 * for it, what the rows show at their end, which the eyes in their cards switch too, whether the rail
 * has the accounts' limits, and whether the Sidebar shows.
 */
export function useWorkbenchSidebarMenu({
	afterMenu,
	hasWorkspaces,
	limits,
	machinesSaved,
	newFolderAvailable,
	newProject,
	rowEnd,
	sidebarShortcutLabel,
	sidebarToggleLabel,
	toggleSidebar,
}: UseWorkbenchSidebarMenuOptions): readonly WorkbenchActionContextMenuEntry[] {
	const intl = useOrchbeeIntl();
	return React.useMemo((): readonly WorkbenchActionContextMenuEntry[] => {
		const check = (
			part: keyof WorkbenchSidebarRowEnd,
			label: string,
		): { checked: boolean; id: string; label: string; onToggle: () => void } => ({
			checked: rowEnd.shown[part],
			id: part,
			label,
			onToggle: () => rowEnd.toggle(part),
		});
		return [
			...(newFolderAvailable && hasWorkspaces
				? [
						{
							icon: 'new-folder',
							id: 'new-project',
							kind: 'command',
							label: intl.formatMessage(workbenchMessages.projectNew),
							onSelect: () => newProject('new'),
						} as const,
					]
				: []),
			{ id: 'row-end-separator', kind: 'separator' },
			{
				checks: [
					check('time', intl.formatMessage(workbenchMessages.sidebarRowEndTime)),
					check('agent', intl.formatMessage(workbenchMessages.sidebarRowEndAgent)),
					...(machinesSaved
						? [
								check('machine', intl.formatMessage(workbenchMessages.sidebarRowEndAgentMachine)),
								check(
									'workspaceMachine',
									intl.formatMessage(workbenchMessages.sidebarRowEndWorkspaceMachine),
								),
							]
						: []),
				],
				icon: 'eye',
				id: 'row-end',
				kind: 'checks',
				label: intl.formatMessage(workbenchMessages.sidebarRowEnd),
			},
			...(limits === undefined
				? []
				: [
						{
							checked: !limits.choice.off,
							icon: 'graph',
							id: 'limits',
							kind: 'check',
							label: intl.formatMessage(usagePageMessages.quota),
							onToggle: () => limits.onChoose({ ...limits.choice, off: !limits.choice.off }),
						} as const,
					]),
			{ id: 'sidebar-separator', kind: 'separator' },
			{
				icon: 'sidebar-left',
				id: 'toggle-sidebar',
				kind: 'command',
				label: sidebarToggleLabel,
				onSelect: () => afterMenu(toggleSidebar),
				shortcut: sidebarShortcutLabel,
			},
		];
	}, [
		afterMenu,
		hasWorkspaces,
		intl,
		limits,
		machinesSaved,
		newFolderAvailable,
		newProject,
		rowEnd,
		sidebarShortcutLabel,
		sidebarToggleLabel,
		toggleSidebar,
	]);
}
