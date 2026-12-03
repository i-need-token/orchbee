import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import type {
	WorkbenchAgentCloseInput,
	WorkbenchAgentConfirmationChooseInput,
	WorkbenchPanelTargetInput,
} from '../actions/workbench-action-ids';
import type {
	WorkbenchActionMenuChoice,
	WorkbenchActionMenuEntry,
} from '../types/workbench-action-menu';
import type {
	WorkbenchWorkspaceAgentRowView,
	WorkbenchWorkspaceTerminalRowView,
} from '../types/workbench-agent-overview';
import type { WorkbenchMachineMenu } from '../types/workbench-machine-menu';

/** The terminal a row's menu acts on, wherever the menu opens. */
export interface WorkbenchAgentRowMenuSubject {
	/** How Orchbee answers the terminal's Agent's confirmations; absent where the Server answers none. */
	readonly confirmation: WorkbenchWorkspaceAgentRowView['confirmation'];
	/** Whether it is its Panel's main terminal, whose row names and closes the whole Panel. */
	readonly main: boolean;
	readonly panelId: string;
	readonly presentationId: TerminalPresentationId;
	readonly tabId: string;
	readonly terminalContextId: string;
}

/** The subject of a Sidebar row's menu. */
export function workbenchAgentRowMenuSubject(
	row: WorkbenchWorkspaceAgentRowView | WorkbenchWorkspaceTerminalRowView,
): WorkbenchAgentRowMenuSubject {
	return {
		confirmation: row.kind === 'agent' ? row.confirmation : undefined,
		main: row.kind === 'terminal' || row.primary,
		panelId: row.panelId,
		presentationId: row.presentationId,
		tabId: row.tabId,
		terminalContextId: row.terminalContextId,
	};
}

export interface WorkbenchAgentRowMenuMessages {
	readonly agentMenuClose: string;
	readonly agentMenuConfirmations: string;
	readonly agentMenuConfirmationsOff: string;
	readonly agentMenuConfirmationsRun: string;
	readonly agentMenuRename: string;
}

export interface WorkbenchAgentRowMenuHandlers {
	readonly canCloseChildTerminal: boolean;
	readonly chooseAgentConfirmation: (input: WorkbenchAgentConfirmationChooseInput) => void;
	readonly closeAgentPanel: (input: WorkbenchAgentCloseInput) => void;
	/** Change machine at every level, where the Session offers it. */
	readonly machineMenu?: WorkbenchMachineMenu | undefined;
	readonly renameAgentPanel: (input: WorkbenchPanelTargetInput) => void;
}

export type WorkbenchAgentRowMenuEntry = WorkbenchActionMenuChoice | WorkbenchActionMenuEntry;

/**
 * The Change machine entry of a row's menu, where the Session offers it: a press on the machine mark
 * the row or simple mode's second line shows opens the same list.
 */
export function workbenchAgentRowMachineEntry(
	{ main, panelId, presentationId, tabId, terminalContextId }: WorkbenchAgentRowMenuSubject,
	machineMenu: WorkbenchMachineMenu | undefined,
): WorkbenchActionMenuEntry | undefined {
	return machineMenu?.({
		kind: 'terminal',
		main,
		panelId,
		presentationId,
		tabId,
		terminalContextId,
	});
}

/**
 * The menu of a main Agent row or a sub-Agent row, wherever it opens: the row itself, simple mode's
 * second line, or the Panel's bottom bar. A main Agent row offers Rename, which names its Panel,
 * Allow confirmations where the Server answers them for its Agent, Change machine where the Session
 * offers it, then Close, which ends the whole Panel with its child terminals. A sub-Agent row offers
 * Allow confirmations and Change machine, then Close, which ends only its child terminal and leaves
 * the main Agent running; a child terminal without an Agent offers Change machine and that Close.
 * Either Close asks first when what it ends runs something.
 */
export function buildWorkbenchAgentRowMenu(
	subject: WorkbenchAgentRowMenuSubject,
	messages: WorkbenchAgentRowMenuMessages,
	{
		canCloseChildTerminal,
		chooseAgentConfirmation,
		closeAgentPanel,
		machineMenu,
		renameAgentPanel,
	}: WorkbenchAgentRowMenuHandlers,
): readonly WorkbenchAgentRowMenuEntry[] {
	const { confirmation, main, panelId, presentationId, tabId, terminalContextId } = subject;
	const panel = { panelId, tabId, terminalContextId };
	const machine = workbenchAgentRowMachineEntry(subject, machineMenu);
	const choose = (answer: WorkbenchAgentConfirmationChooseInput['answer']) => () =>
		chooseAgentConfirmation({ answer, presentationId });
	const agentEntries: readonly WorkbenchAgentRowMenuEntry[] = [
		...(main
			? [
					{
						icon: 'edit',
						id: 'rename-agent',
						kind: 'command',
						label: messages.agentMenuRename,
						onSelect: () => renameAgentPanel(panel),
					} as const,
				]
			: []),
		...(confirmation === undefined
			? []
			: [
					{
						icon: 'keyboard',
						id: 'agent-confirmations',
						kind: 'choice',
						label: messages.agentMenuConfirmations,
						options: [
							{ id: 'off', label: messages.agentMenuConfirmationsOff, onSelect: choose('off') },
							{ id: 'run', label: messages.agentMenuConfirmationsRun, onSelect: choose('run') },
							{
								id: 'agent-type',
								label: confirmation.agentTypeLabel,
								onSelect: choose('agent-type'),
							},
						],
						value: confirmation.choice,
					} as const,
				]),
		...(machine === undefined ? [] : [machine]),
	];
	if (!main && !canCloseChildTerminal) return agentEntries;
	return [
		...agentEntries,
		...(agentEntries.length === 0 ? [] : [{ id: 'agent-separator', kind: 'separator' } as const]),
		{
			destructive: true,
			icon: 'close',
			id: 'close-agent',
			kind: 'command',
			label: messages.agentMenuClose,
			onSelect: () => closeAgentPanel(main ? panel : { ...panel, presentationId }),
		},
	];
}
