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
 * panel header's menu, which names the panel, then Split right and Split below, New child terminal
 * with the new-Tab menu's choices, unavailable with its reason once the Panel holds sixteen,
 * Maximize only beside another panel and Take control only while another Client holds the panel's size, then the
 * red Close. The other split directions, resizing and equalizing stay in Search and their
 * shortcuts. Opening the menu focuses its panel, so a row's active-panel shortcut does what the row
 * does.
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
		...childTerminalEntries(panelId, view),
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

/** New child terminal ▸, where the New Tab button offers choices; a full Panel says why it takes none. */
function childTerminalEntries(
	panelId: string,
	view: WorkbenchPanelWorkspaceView,
): readonly WorkbenchActionMenuEntry[] {
	const groups = view.childTerminalChoices(panelId);
	if (groups === undefined) return [];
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
	return [
		{
			groups,
			icon: 'add',
			id: 'new-child-terminal',
			kind: 'submenu',
			label: view.messages.newChildTerminal,
		},
	];
}
