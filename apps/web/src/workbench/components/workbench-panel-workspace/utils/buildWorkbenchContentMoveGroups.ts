import type { ProductIconName } from '@orchbee/ui/components';

import type { WorkbenchMoveScene } from '../../../model/readWorkbenchMoveScene';
import type { WorkbenchAreaPlace } from '../../../model/workbench-docked-layout';
import type {
	WorkbenchActionMenuCommand,
	WorkbenchActionMenuGroup,
} from '../../../types/workbench-action-menu';
import type { WorkbenchContentDestination } from '../../../types/workbench-authority';
import {
	collectPanelLeaves,
	panelContentTitle,
	panelShownContent,
	type PanelLeaf,
	type TabPanelWorkspace,
} from '../model/panel-workspace-state';

/** The words of a content's Move to list. */
export interface WorkbenchContentMoveMessages {
	readonly aloneInTab: string;
	readonly aloneInWindow: string;
	readonly area: string;
	readonly float: string;
	readonly floatingWindow: string;
	readonly intoTab: string;
	readonly joinPanel: string;
	readonly layout: string;
	readonly maximized: string;
	readonly newTab: string;
	readonly noOtherPanel: string;
	readonly noOtherTab: string;
	readonly onlyContent: string;
	/** Where a docked Area sits, after its name where another in the list has the same. */
	readonly place: (place: WorkbenchAreaPlace) => string;
	readonly splitBelow: string;
	readonly splitRight: string;
	readonly workspace: string;
}

interface WorkbenchContentMoveGroupsOptions {
	readonly maximized: boolean;
	readonly messages: WorkbenchContentMoveMessages;
	readonly move: (destination: WorkbenchContentDestination) => void;
	readonly panel: PanelLeaf;
	readonly scene: WorkbenchMoveScene;
	readonly tab: TabPanelWorkspace;
}

/**
 * A content's Move to list, the same for its tab's right-click menu and the keyboard's menu: New Tab,
 * New floating window, Split right and Split below; Join Panel lists the Tab's other Panels, Into Tab
 * the Area's other Tabs, where the content joins the rightmost Panel, New Tab in Area the
 * Workspace's other Areas of Tabs, each after its name a floating window or, where another has its
 * name, where a docked one sits, and Other Workspace the other Workspaces, where the content becomes
 * a new Tab of the layout. A row that would change nothing stays, dimmed, and says why.
 */
export function buildWorkbenchContentMoveGroups({
	maximized,
	messages,
	move,
	panel,
	scene,
	tab,
}: WorkbenchContentMoveGroupsOptions): readonly WorkbenchActionMenuGroup[] {
	const panels = collectPanelLeaves(tab.root);
	const onlyContent = panel.contents.length === 1;
	const aloneInTab = onlyContent && panels.length === 1;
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
	const splitUnavailable = onlyContent ? messages.onlyContent : undefined;
	const split = (direction: 'below' | 'right') =>
		command(
			`split-${direction}`,
			direction === 'right' ? 'panels' : 'split-down',
			direction === 'right' ? messages.splitRight : messages.splitBelow,
			onlyContent || maximized
				? null
				: { direction, kind: 'split', tabId: tab.tabId, targetPanelId: panel.id },
			splitUnavailable ?? (maximized ? messages.maximized : undefined),
		);
	const otherPanels = panels.filter((each) => each.id !== panel.id);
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
				split('right'),
				split('below'),
			],
			id: 'move-content-places',
		},
		{
			commands:
				otherPanels.length === 0
					? [command('join-panel-none', 'panels', messages.noOtherPanel, null)]
					: otherPanels.map((each) =>
							command(
								`join-panel-${each.id}`,
								'panels',
								panelContentTitle(panelShownContent(each)),
								{
									kind: 'panel',
									panelId: each.id,
									tabId: tab.tabId,
								},
							),
						),
			id: 'move-content-panels',
			label: messages.joinPanel,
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
