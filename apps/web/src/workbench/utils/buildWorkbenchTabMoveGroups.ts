import type { ProductIconName } from '@orchbee/ui/components';

import type { WorkbenchMoveScene } from '../model/readWorkbenchMoveScene';
import type { WorkbenchAreaPlace } from '../model/workbench-docked-layout';
import type {
	WorkbenchActionMenuCommand,
	WorkbenchActionMenuGroup,
} from '../types/workbench-action-menu';
import type { WorkbenchTabDestination } from '../types/workbench-authority';

/** The words of a Tab's Move to list. */
export interface WorkbenchTabMoveMessages {
	readonly aloneInArea: string;
	readonly area: string;
	readonly float: string;
	readonly inFloatingWindow: string;
	readonly intoTab: string;
	readonly layout: string;
	readonly newAreaBelow: string;
	readonly newAreaRight: string;
	readonly noOtherTab: string;
	/** Where a docked Area sits, after its name where another in the list has the same. */
	readonly place: (place: WorkbenchAreaPlace) => string;
	readonly workspace: string;
}

interface WorkbenchTabMoveGroupsOptions {
	/**
	 * Joins the Tab's one Panel to another Tab of its Area, right of all that Tab's Panels; absent
	 * while the Tab holds more than one Panel, which only a whole Tab's move takes along.
	 */
	readonly joinTab: ((targetTabId: string) => void) | undefined;
	readonly messages: WorkbenchTabMoveMessages;
	readonly move: (destination: WorkbenchTabDestination) => void;
	readonly scene: WorkbenchMoveScene;
	/** The Tabs that move: one Tab, or a Tab Group's Tabs. */
	readonly tabIds: readonly string[];
}

/**
 * A Tab's Move to list, the same for its right-click menu and the keyboard's menu: a new Area on the
 * right or below, beside its own docked Area or, from the floating window, beside the docked Area
 * this window's keys last acted on; the floating window; for a Tab of one Panel, Into Tab lists the
 * Area's other Tabs, which its Panel joins on the right; Area lists the Workspace's other docked
 * Areas of Tabs, each after its name where it sits while another has that name, and Other Workspace
 * the other Workspaces, whose first Area of Tabs it ends. A row that would change nothing stays,
 * dimmed, and says why. A Tab Group's list moves all its Tabs at once.
 */
export function buildWorkbenchTabMoveGroups({
	joinTab,
	messages,
	move,
	scene,
	tabIds,
}: WorkbenchTabMoveGroupsOptions): readonly WorkbenchActionMenuGroup[] {
	// A row whose destination is null changes nothing; its detail says why, where its label does not.
	const command = (
		id: string,
		icon: ProductIconName,
		label: string,
		select: (() => void) | null,
		detail?: string,
	): WorkbenchActionMenuCommand => ({
		detail,
		disabled: select === null,
		icon,
		id,
		kind: 'command',
		label,
		onSelect: () => select?.(),
	});
	const moveTo = (destination: WorkbenchTabDestination | null) =>
		destination === null ? null : () => move(destination);
	const moved = new Set(tabIds);
	// What moves is all its Area holds.
	const alone = scene.tabs.every((each) => moved.has(each.tabId));
	const { beside } = scene;
	const newArea = (direction: 'below' | 'right') =>
		command(
			`new-area-${direction}`,
			direction === 'right' ? 'panels' : 'split-down',
			direction === 'right' ? messages.newAreaRight : messages.newAreaBelow,
			moveTo(
				// The only Tab of a docked Area would only leave it empty beside itself.
				alone && !scene.floating
					? null
					: { direction, kind: 'new-area', target: { kind: 'tabs', terminalContextId: beside } },
			),
			alone && !scene.floating ? messages.aloneInArea : undefined,
		);
	const otherTabs = scene.tabs.filter((each) => !moved.has(each.tabId));
	return [
		{
			commands: [
				newArea('right'),
				newArea('below'),
				scene.floating
					? command('float', 'open-in-window', messages.float, null, messages.inFloatingWindow)
					: command('float', 'open-in-window', messages.float, moveTo({ kind: 'float' })),
			],
			id: 'move-tab-places',
		},
		...(joinTab === undefined
			? []
			: [
					{
						commands:
							otherTabs.length === 0
								? [command('into-tab-none', 'tabs', messages.noOtherTab, null)]
								: otherTabs.map((each) =>
										command(`into-tab-${each.tabId}`, 'tabs', each.title, () =>
											joinTab(each.tabId),
										),
									),
						id: 'move-tab-tabs',
						label: messages.intoTab,
					},
				]),
		...(scene.areas.length === 0
			? []
			: [
					{
						commands: scene.areas.map((area) =>
							command(
								`area-${area.terminalContextId}`,
								'layout',
								area.name === '' ? messages.layout : area.name,
								moveTo({ kind: 'area', terminalContextId: area.terminalContextId }),
								area.place === null ? undefined : messages.place(area.place),
							),
						),
						id: 'move-tab-areas',
						label: messages.area,
					},
				]),
		...(scene.workspaces.length === 0
			? []
			: [
					{
						commands: scene.workspaces.map((workspace) =>
							command(
								`workspace-${workspace.terminalContextId}`,
								'layout',
								workspace.name,
								moveTo({ kind: 'area', terminalContextId: workspace.terminalContextId }),
								workspace.project ?? undefined,
							),
						),
						id: 'move-tab-workspaces',
						label: messages.workspace,
					},
				]),
	];
}
