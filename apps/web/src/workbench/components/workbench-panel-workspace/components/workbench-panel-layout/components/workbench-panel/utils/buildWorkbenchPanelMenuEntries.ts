import type { ActionInvocationSource } from '@orchbee/actions';

import { WORKBENCH_ACTION_IDS } from '../../../../../../../actions/workbench-action-ids';
import { findPanel } from '../../../../../model/panel-workspace-state';
import type {
	WorkbenchActionMenuCommand,
	WorkbenchActionMenuEntry,
} from '../../../../../../../types/workbench-action-menu';
import { newTabMenuEntries } from '../../../../../../../utils/newTabMenuEntries';
import type { WorkbenchPanelWorkspaceView } from '../../../../../types/panel-workspace-view';

interface WorkbenchPanelMenuOptions {
	/** Whether the rows follow a web page's own in its address bar's `⋯`, which has its machine's already. */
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
	/**
	 * Find in the terminal the Panel shows, which only the header's menus pass: the terminal's
	 * right-click menu has it among the terminal's own rows.
	 */
	readonly find?: WorkbenchActionMenuCommand | undefined;
	/** What the menu of its own Tab has of the file the Panel shows, which only the header's menus pass. */
	readonly fileRows?: readonly WorkbenchActionMenuCommand[] | undefined;
	/**
	 * The terminal Start Agent in this terminal starts in: the one a right-click menu opened on, or the
	 * one the header's Panel shows. Absent or null where the menu stands for no terminal, as while a
	 * conversation stands in the main terminal's place.
	 */
	readonly agentStartPresentationId?: string | null | undefined;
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
 * A panel's menu: Rename only in the panel header's menu, which names the panel's terminal, then Split
 * right and Split below; Find in the header's menus, then Start Agent in this terminal and New child
 * terminal, for a terminal; Maximize only beside another panel, Move to where the authority moves
 * contents, Take control only while another Client holds the panel's size and Change machine where the
 * Session offers it; the rows of a file; then the red Close. What makes another Tab, as New Web Page
 * does, stays with the Tab row's New Tab menu. The other split directions, resizing and equalizing
 * stay in Search and their shortcuts. Opening the menu focuses its panel, so a row's active-panel
 * shortcut does what the row does, and Close shows the Close key only where that key closes what the
 * row closes.
 */
export function buildWorkbenchPanelMenuEntries({
	afterPageRows = false,
	agentStartPresentationId = null,
	close,
	fileRows = [],
	find,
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
	const newEntries: readonly WorkbenchActionMenuEntry[] = [
		...(find === undefined ? [] : [find]),
		...terminalAgentStartEntries(panelId, agentStartPresentationId, view),
		...childTerminalEntries(panelId, source, view),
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
					{ id: 'panel-terminal-actions', kind: 'separator' } as const,
					...newEntries,
					...(panelActions.length === 0
						? []
						: [{ id: 'panel-layout-actions', kind: 'separator' } as const, ...panelActions]),
				]),
		...(fileRows.length === 0
			? []
			: [{ id: 'panel-file-actions', kind: 'separator' } as const, ...fileRows]),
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
 * New child terminal, one row: where the New Tab button offers choices it opens that menu's launch
 * profiles and Agents, and where the default profile is the only choice it starts one with it. Only a
 * terminal has child terminals, so a Panel that shows a file or a page has no such row.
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
	const { sections } = creation;
	if (sections === undefined) {
		return [
			{
				icon: 'add',
				id: 'new-child-terminal',
				kind: 'command',
				label: view.messages.newChildTerminal,
				onSelect: () => creation.create(source),
			},
		];
	}
	return [
		{
			entries: () => newTabMenuEntries(sections),
			icon: 'add',
			id: 'new-child-terminal',
			kind: 'menu',
			label: view.messages.newChildTerminal,
			live: true,
			onOpenChange: (open) => {
				if (open) creation.lookForAgents('list');
			},
		},
	];
}

/**
 * Start Agent in this terminal, one row above New child terminal: the Agents as the New Tab menu lists
 * them, and the one chosen starts in the terminal the menu stands for, at its shell's prompt, with the
 * person's launch settings. A terminal that already runs an Agent keeps the row, unavailable. A menu
 * that stands for no terminal has no such row, nor has one where the window starts no Agent in a
 * running terminal.
 */
function terminalAgentStartEntries(
	panelId: string,
	presentationId: string | null,
	view: WorkbenchPanelWorkspaceView,
): readonly WorkbenchActionMenuEntry[] {
	const sections =
		presentationId === null ? undefined : view.terminalAgentStart?.(panelId, presentationId);
	if (presentationId === null || sections === undefined) return [];
	const row = {
		icon: 'agent',
		id: 'start-agent-in-terminal',
		label: view.messages.startAgentInTerminal,
	} as const;
	return view.presentationAgentStatuses.has(presentationId)
		? [{ ...row, disabled: true, kind: 'command', onSelect: () => undefined }]
		: [
				{
					...row,
					entries: () => newTabMenuEntries(sections),
					kind: 'menu',
					live: true,
					onOpenChange: (open) => {
						if (open) view.childTerminalCreation(panelId)?.lookForAgents('list');
					},
				},
			];
}
