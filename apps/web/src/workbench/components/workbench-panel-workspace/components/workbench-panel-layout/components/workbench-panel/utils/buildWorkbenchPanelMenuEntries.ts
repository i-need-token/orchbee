import type { ActionInvocationSource } from '@orchbee/actions';

import { WORKBENCH_ACTION_IDS } from '../../../../../../../actions/workbench-action-ids';
import { findPanel } from '../../../../../model/panel-workspace-state';
import type {
	WorkbenchActionMenuCommand,
	WorkbenchActionMenuEntry,
} from '../../../../../../../types/workbench-action-menu';
import type { WorkbenchPanelWorkspaceView } from '../../../../../types/panel-workspace-view';

interface WorkbenchPanelMenuOptions {
	/**
	 * Whether the rows follow a web page's own in its address bar's `⋯`, which has its machine's
	 * already, and stands right under New Tab, where pages are made.
	 */
	readonly afterPageRows?: boolean | undefined;
	/**
	 * The red Close, absent where there is none: the header's menus close the Panel, and a terminal's
	 * right-click menu closes the terminal it opened on. `shortcut` names the key that does what the
	 * row does, where one does.
	 */
	readonly close:
		| {
				readonly run: (source: WorkbenchPanelMenuOptions['source']) => void;
				readonly shortcut: string | undefined;
		  }
		| undefined;
	readonly panelId: string;
	/**
	 * Only the header's menu offers Rename, for the terminal the Panel holds, as a file and a page name
	 * themselves; the terminal's right-click menu leaves it to the header.
	 */
	readonly rename?: boolean | undefined;
	readonly source: Extract<ActionInvocationSource, 'context-menu' | 'menu'>;
	readonly split: (direction: 'below' | 'right') => void;
	/** Present only while another Client holds the panel's size. */
	readonly takeControl?: WorkbenchActionMenuCommand | undefined;
	readonly view: WorkbenchPanelWorkspaceView;
}

/**
 * A panel's menu, composed as the TUI's pane menu with no GUI-only section: Rename only in the
 * panel header's menu, which names the panel's terminal, then Split right and Split below; the New child
 * terminal group, with New Web Page where this window opens pages and the page of ports and processes
 * for a terminal; Maximize only beside another
 * panel, Move to where the authority moves contents, Take control only while another Client holds the
 * panel's size and Change machine where the Session offers it; then the red Close. The other split directions, resizing and equalizing stay in Search and their
 * shortcuts. Opening the menu focuses its panel, so a row's active-panel shortcut does what the row
 * does, and Close shows the Close key only where that key closes what the row closes.
 */
export function buildWorkbenchPanelMenuEntries({
	afterPageRows = false,
	close,
	panelId,
	rename = false,
	source,
	split,
	takeControl,
	view,
}: WorkbenchPanelMenuOptions): readonly WorkbenchActionMenuEntry[] {
	const isMaximized = view.maximizedPanelId === panelId;
	const machine = afterPageRows ? undefined : view.panelMachineMenu(panelId);
	const panel = view.activeTab === null ? null : findPanel(view.activeTab.root, panelId);
	const floatRow = view.contentFloatRow(panelId, source);
	const newWebPage = afterPageRows ? null : view.newWebPage(panelId, source);
	const newEntries: readonly WorkbenchActionMenuEntry[] = [
		...childTerminalEntries(panelId, source, view),
		...(newWebPage === null
			? []
			: [
					{
						icon: 'globe',
						id: 'new-web-page',
						kind: 'command',
						label: view.messages.newWebPage,
						onSelect: newWebPage,
					} satisfies WorkbenchActionMenuCommand,
				]),
		// What runs in the terminals, asked of a terminal; other contents run nothing there.
		...(view.processesPageRow === undefined || panel?.content.kind !== 'terminal'
			? []
			: [view.processesPageRow(source)]),
	];
	const panelActions: readonly WorkbenchActionMenuEntry[] = [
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
		...(floatRow === null ? [] : [floatRow]),
		...(takeControl === undefined ? [] : [takeControl]),
		...(machine === undefined ? [] : [machine]),
	];
	return [
		...(rename && panel?.content.kind === 'terminal'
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
		...(newEntries.length === 0
			? panelActions
			: [
					{ id: 'panel-child-terminal-actions', kind: 'separator' } as const,
					...newEntries,
					...(panelActions.length === 0
						? []
						: [{ id: 'panel-layout-actions', kind: 'separator' } as const, ...panelActions]),
				]),
		...(close === undefined
			? []
			: [
					{ id: 'panel-close-actions', kind: 'separator' } as const,
					{
						destructive: true,
						icon: 'close',
						id: 'close',
						kind: 'command',
						label: view.messages.close,
						onSelect: () => close.run(source),
						shortcut: close.shortcut,
					} satisfies WorkbenchActionMenuCommand,
				]),
	];
}

/**
 * The New child terminal group, where the New Tab button offers choices: New child terminal starts
 * one with the default launch profile, and where there is more to choose, Start in new child
 * terminal opens every launch profile and Agent under a search field. Only a terminal has child
 * terminals, so a Panel that shows a file or a page has no such group.
 */
function childTerminalEntries(
	panelId: string,
	source: WorkbenchPanelMenuOptions['source'],
	view: WorkbenchPanelWorkspaceView,
): readonly WorkbenchActionMenuEntry[] {
	const panel = view.activeTab === null ? null : findPanel(view.activeTab.root, panelId);
	if (panel?.content.kind !== 'terminal') return [];
	const creation = view.childTerminalCreation(panelId);
	if (creation === undefined) return [];
	const create: WorkbenchActionMenuCommand = {
		icon: 'add',
		id: 'new-child-terminal',
		kind: 'command',
		label: view.messages.newChildTerminal,
		onSelect: () => creation.create(source),
	};
	if (creation.catalog === undefined) return [create];
	return [
		create,
		{
			...creation.catalog,
			icon: 'agent',
			id: 'start-in-new-child-terminal',
			kind: 'search-submenu',
			label: view.messages.startInNewChildTerminal,
		},
	];
}
