import type { ProductIconName } from '@orchbee/ui/components';

import type { WorkbenchMoveScene } from '../../../model/readWorkbenchMoveScene';
import type { WorkbenchAreaPlace } from '../../../model/workbench-docked-layout';
import type {
	WorkbenchActionMenuCommand,
	WorkbenchActionMenuGroup,
} from '../../../types/workbench-action-menu';
import type { WorkbenchContentDestination } from '../../../types/workbench-authority';
import { collectPanelLeaves, type TabPanelWorkspace } from '../model/panel-workspace-state';

/** The words of a content's Move to list. */
export interface WorkbenchContentMoveMessages {
	readonly aloneInTab: string;
	readonly aloneInWindow: string;
	readonly area: string;
	readonly float: string;
	readonly floatingWindow: string;
	readonly intoTab: string;
	readonly layout: string;
	readonly newTab: string;
	readonly noOtherTab: string;
	/** Where a docked Area sits, after its name where another in the list has the same. */
	readonly place: (place: WorkbenchAreaPlace) => string;
	readonly workspace: string;
}

interface WorkbenchContentMoveGroupsOptions {
	readonly messages: WorkbenchContentMoveMessages;
	readonly move: (destination: WorkbenchContentDestination) => void;
	readonly scene: WorkbenchMoveScene;
	readonly tab: TabPanelWorkspace;
}

/**
 * A Panel's content's Move to list, for the keyboard's menu: New Tab and New floating window; Into
 * Tab lists the Area's other Tabs, where the content stands right of the rightmost Panel, New Tab in
 * Area the Workspace's other Areas of Tabs, each after its name a floating window or, where another
 * has its name, where a docked one sits, and Other Workspace the other Workspaces, where the content
 * becomes a new Tab of the layout. A row that would change nothing stays, dimmed, and says why.
 */
export function buildWorkbenchContentMoveGroups({
	messages,
	move,
	scene,
	tab,
}: WorkbenchContentMoveGroupsOptions): readonly WorkbenchActionMenuGroup[] {
	const aloneInTab = collectPanelLeaves(tab.root).length === 1;
	const aloneInWindow = aloneInTab && scene.floating && scene.tabs.length === 1;
	const areaDetail = ({ floating, place }: WorkbenchMoveScene['areas'][number]) => {
		if (floating) return messages.floatingWindow;
		return place === null ? undefined : messages.place(place);
	};
	// A row whose destination is null changes nothing; its detail says why, where its label does not.
	const command = (
		id: string,
		icon: ProductIconName,
		label: string,
		destination: WorkbenchContentDestination | null,
		detail?: string,
	): WorkbenchActionMenuCommand => ({
		detail,
		disabled: destination === null,
		icon,
		id,
		kind: 'command',
		label,
		onSelect: () => {
			if (destination !== null) move(destination);
		},
	});
	const otherTabs = scene.tabs.filter((each) => each.tabId !== tab.tabId);
	return [
		{
			commands: [
				command(
					'new-tab',
					'tabs',
					messages.newTab,
					aloneInTab ? null : { kind: 'new-tab' },
					aloneInTab ? messages.aloneInTab : undefined,
				),
				aloneInWindow
					? command('float', 'open-in-window', messages.float, null, messages.aloneInWindow)
					: command('float', 'open-in-window', messages.float, { kind: 'float' }),
			],
			id: 'move-content-places',
		},
		{
			commands:
				otherTabs.length === 0
					? [command('into-tab-none', 'tabs', messages.noOtherTab, null)]
					: otherTabs.map((each) =>
							command(`into-tab-${each.tabId}`, 'tabs', each.title, {
								direction: 'right',
								kind: 'split',
								tabId: each.tabId,
							}),
						),
			id: 'move-content-tabs',
			label: messages.intoTab,
		},
		...(scene.areas.length === 0
			? []
			: [
					{
						commands: scene.areas.map((area) =>
							command(
								`area-${area.terminalContextId}`,
								area.floating ? 'open-in-window' : 'layout',
								area.name === '' ? messages.layout : area.name,
								{ kind: 'new-tab', terminalContextId: area.terminalContextId },
								areaDetail(area),
							),
						),
						id: 'move-content-areas',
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
								{ kind: 'new-tab', terminalContextId: workspace.terminalContextId },
								workspace.project ?? undefined,
							),
						),
						id: 'move-content-workspaces',
						label: messages.workspace,
					},
				]),
	];
}
