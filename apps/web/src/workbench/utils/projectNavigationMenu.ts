import type { WorkbenchProjectNavigationMessages } from '../components/workbench-sidebar/types/workbench-sidebar-types';
import type { WorkbenchActionMenuEntry } from '../types/workbench-action-menu';

interface ProjectNavigationMenuOptions {
	readonly dissolve: () => void;
	/** The Project's icon; undefined where the Session keeps none. */
	readonly icon:
		| {
				/** Whether a person chose one, which a Project can go without again. */
				readonly chosen: boolean;
				readonly reset: () => void;
				readonly showChooser: () => void;
		  }
		| undefined;
	readonly messages: WorkbenchProjectNavigationMessages;
	readonly showRename: () => void;
	/** The rows that start work in the Project, which its `+` offers too. */
	readonly startWork: readonly WorkbenchActionMenuEntry[];
}

/** A Project's menu, which its heading in the Sidebar opens and its tile in the rail. */
export function projectNavigationMenu({
	dissolve,
	icon,
	messages,
	showRename,
	startWork,
}: ProjectNavigationMenuOptions): readonly WorkbenchActionMenuEntry[] {
	return [
		...startWork,
		{ id: 'start-work-separator', kind: 'separator' },
		{
			icon: 'edit',
			id: 'rename-project',
			kind: 'command',
			label: messages.projectMenuRename,
			onSelect: showRename,
		},
		...(icon === undefined
			? []
			: [
					{
						icon: 'icon-tile' as const,
						id: 'project-icon',
						kind: 'command' as const,
						label: messages.iconMenu,
						onSelect: icon.showChooser,
					},
					...(icon.chosen
						? [
								{
									icon: 'discard' as const,
									id: 'project-icon-reset',
									kind: 'command' as const,
									label: messages.iconMenuReset,
									onSelect: icon.reset,
								},
							]
						: []),
				]),
		{ id: 'dissolve-project-separator', kind: 'separator' },
		// Dissolving keeps every Workspace, so it is not destructive.
		{
			icon: 'ungroup',
			id: 'dissolve-project',
			kind: 'command',
			label: messages.projectMenuDissolve,
			onSelect: dissolve,
		},
	];
}
