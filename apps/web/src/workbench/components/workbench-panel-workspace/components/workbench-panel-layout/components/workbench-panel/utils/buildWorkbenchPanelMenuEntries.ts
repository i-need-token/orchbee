import type { ActionInvocationSource } from '@orchbee/actions';
import { WORKBENCH_MAXIMUM_CHILD_PRESENTATIONS_PER_PANEL } from '@orchbee/workbench-client-protocol';

import { WORKBENCH_ACTION_IDS } from '../../../../../../../actions/workbench-action-ids';
import { findPanel } from '../../../../../model/panel-workspace-state';
import type {
	WorkbenchActionMenuCommand,
	WorkbenchActionMenuEntry,
} from '../../../../../../../types/workbench-action-menu';
import type { WorkbenchPanelWorkspaceView } from '../../../../../types/panel-workspace-view';

interface WorkbenchPanelMenuOptions {
	readonly panelId: string;
	/** Only the header's menu offers Rename; the terminal's right-click menu leaves it to the header. */
	readonly rename?: boolean | undefined;
	readonly source: Extract<ActionInvocationSource, 'context-menu' | 'menu'>;
	readonly split: (direction: 'below' | 'right') => void;
	/** Present only while another Client holds the panel's size. */
	readonly takeControl?: WorkbenchActionMenuCommand | undefined;
	readonly view: WorkbenchPanelWorkspaceView;
}

/**
 * A panel's menu, composed as the TUI's pane menu with no GUI-only section: Rename only in the
 * panel header's menu, which names the panel, then Split right and Split below, New child terminal,
 * unavailable with its reason once the Panel holds sixteen, Maximize only beside another panel,
 * Take control only while another Client holds the panel's size and Change machine where the
 * Session offers it, then the red Close. The other split directions, resizing and equalizing stay in
 * Search and their shortcuts. Opening the menu focuses its panel, so a row's active-panel shortcut
 * does what the row does.
 */
export function buildWorkbenchPanelMenuEntries({
	panelId,
	rename = false,
	source,
	split,
	takeControl,
	view,
}: WorkbenchPanelMenuOptions): readonly WorkbenchActionMenuEntry[] {
	const isMaximized = view.maximizedPanelId === panelId;
	const machine = view.panelMachineMenu(panelId);
	return [
		...(rename
			? [
					{
						icon: 'edit',
						id: 'rename-panel',
						kind: 'command',
						label: view.messages.rename,
						onSelect: () => view.renamePanel(panelId, source),
					} satisfies WorkbenchActionMenuCommand,
				]
			: []),
		{
			icon: 'panels',
			id: 'split-panel-right',
			kind: 'command',
			label: view.messages.splitRight,
			onSelect: () => split('right'),
			shortcut: view.shortcutLabelForAction(WORKBENCH_ACTION_IDS.splitActivePanelRight),
		},
		{
			icon: 'split-down',
			id: 'split-panel-below',
			kind: 'command',
			label: view.messages.splitBelow,
			onSelect: () => split('below'),
			shortcut: view.shortcutLabelForAction(WORKBENCH_ACTION_IDS.splitActivePanelBelow),
		},
		...childTerminalEntries(panelId, source, view),
		...(view.panelCount < 2
			? []
			: [
					{
						icon: isMaximized ? 'screen-normal' : 'screen-full',
						id: 'toggle-panel-maximization',
						kind: 'command',
						label: isMaximized ? view.messages.restore : view.messages.maximize,
						onSelect: () => view.togglePanelMaximization(panelId, source),
						shortcut: view.shortcutLabelForAction(
							WORKBENCH_ACTION_IDS.toggleActivePanelMaximization,
						),
					} satisfies WorkbenchActionMenuCommand,
				]),
		...(takeControl === undefined ? [] : [takeControl]),
		...(machine === undefined ? [] : [machine]),
		{ id: 'panel-close-actions', kind: 'separator' },
		{
			destructive: true,
			icon: 'close',
			id: 'close-active-terminal',
			kind: 'command',
			label: view.messages.close,
			onSelect: () => view.closeActiveTerminal(panelId, source),
			shortcut: view.shortcutLabelForAction(WORKBENCH_ACTION_IDS.closeActiveTerminal),
		},
	];
}

/**
 * New child terminal, where the New Tab button offers choices: the row starts one with the default
 * launch profile, and where there is more to choose its arrow opens every launch profile and Agent
 * under a search field. A full Panel says why it takes none.
 */
function childTerminalEntries(
	panelId: string,
	source: WorkbenchPanelMenuOptions['source'],
	view: WorkbenchPanelWorkspaceView,
): readonly WorkbenchActionMenuEntry[] {
	const creation = view.childTerminalCreation(panelId);
	if (creation === undefined) return [];
	const panel = view.activeTab === null ? null : findPanel(view.activeTab.root, panelId);
	if ((panel?.childPresentations.length ?? 0) >= WORKBENCH_MAXIMUM_CHILD_PRESENTATIONS_PER_PANEL) {
		return [
			{
				disabled: true,
				icon: 'add',
				id: 'new-child-terminal',
				kind: 'command',
				label: view.messages.newChildTerminal,
				detail: view.messages.panelFull,
				onSelect: () => undefined,
			},
		];
	}
	const create = () => creation.create(source);
	return [
		creation.catalog === undefined
			? {
					icon: 'add',
					id: 'new-child-terminal',
					kind: 'command',
					label: view.messages.newChildTerminal,
					onSelect: create,
				}
			: {
					...creation.catalog,
					icon: 'add',
					id: 'new-child-terminal',
					kind: 'search-submenu',
					label: view.messages.newChildTerminal,
					onSelect: create,
					submenuLabel: view.messages.newChildTerminalMenu,
				},
	];
}
