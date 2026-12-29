import {
	defineAction,
	type ActionConfirmation,
	type ActionDisposable,
	type ActionExecutionContext,
	type ActionResult,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { webPageMessages, workbenchMessages, workbenchTabMessages } from '@orchbee/i18n';

import {
	findPanel,
	getTerminalDisplayTitle,
	panelTerminal,
	panelTerminalPresentations,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchAuthority } from '../types/workbench-authority';
import type { WorkbenchLeaveWorkspaces } from '../types/workbench-leave-workspaces';
import type { WorkbenchOtherMachines } from '../types/workbench-other-machines';
import { findWorkbenchWebPage } from '../web-pages/findWorkbenchWebPage';
import { movePageConfirmingLeave } from '../web-pages/movePageConfirmingLeave';
import { changeWorkspaceMachine, type WorkbenchMachineMovePorts } from './changeWorkspaceMachine';
import {
	WORKBENCH_ACTION_IDS,
	type WorkbenchActionCatalog,
	type WorkbenchTerminalMachineInput,
	workbenchTabMachineInput,
	workbenchTerminalMachineInput,
	workbenchWebPageMachineInput,
	workbenchWorkspaceMachineInput,
} from './workbench-action-ids';

/** This computer, as a level's machine. */
const LOCAL = 'local';

interface RegisterWorkbenchMachineActionsOptions {
	readonly authority: WorkbenchAuthority;
	/** Asks about the File Bar's unsaved edits of Workspaces whose files follow them elsewhere. */
	readonly leaveWorkspaces?: WorkbenchLeaveWorkspaces | undefined;
	/** Takes along what is open in a Workspace that goes to another machine. */
	readonly machineMove: WorkbenchMachineMovePorts;
	readonly otherMachines?: Pick<WorkbenchOtherMachines, 'getSnapshot'> | undefined;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly scope: ActionScope;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
}

/**
 * Change machine where remote nodes run, at every level of the Session. A Workspace's or a Tab's new
 * terminals open on the machine chosen while every running terminal stays where it runs, so a Tab
 * asks nothing first; a Workspace asks whether the idle terminals and web pages open in it go along,
 * while there are any. A terminal starts again on the machine, so its change asks first while it runs
 * a program, as its own Action once the Server has said so, with Restart focused in the destructive
 * tone; the question appears on its own, so a key meant for the terminal never answers it. Where the
 * Session serves web pages, a page opens its address again on the machine chosen with the same
 * profile, in a new instance, and asks nothing.
 */
export function registerWorkbenchMachineActions({
	authority,
	leaveWorkspaces,
	machineMove,
	otherMachines,
	projectWorkspaceRuntime,
	scope,
	typedRuntime,
}: RegisterWorkbenchMachineActionsOptions): readonly ActionDisposable[] {
	const { webContents } = authority;
	const enabled = () => ({ kind: 'enabled' as const });
	const terminalExecution = {
		concurrency: 'serialize' as const,
		// One change of a terminal waits for an earlier change of the same Panel.
		concurrencyKey: (input: WorkbenchTerminalMachineInput) =>
			`${input.terminalContextId}:${input.tabId}:${input.panelId}`,
		mode: 'foreground' as const,
	};
	const terminalLevel = (input: WorkbenchTerminalMachineInput) => ({
		kind: 'terminal' as const,
		panelId: input.panelId,
		...(input.presentationId === undefined ? {} : { presentationId: input.presentationId }),
		tabId: input.tabId,
		terminalContextId: input.terminalContextId,
	});
	/** The name the terminal's Panel or bar item shows, which the question says will stop. */
	const programOf = (input: WorkbenchTerminalMachineInput): string => {
		const tab = projectWorkspaceRuntime
			.getTerminalContext(input.terminalContextId)
			?.panelWorkspaceStore.getSnapshot()
			.tabs.find((candidate) => candidate.tabId === input.tabId);
		const panel = tab === undefined ? null : findPanel(tab.root, input.panelId);
		if (panel === null) return '';
		const terminal =
			input.presentationId === undefined
				? panelTerminal(panel)?.primaryPresentation
				: panelTerminalPresentations(panel).find(
						(child) => child.presentationId === input.presentationId,
					);
		return terminal === undefined ? '' : getTerminalDisplayTitle(terminal).trim();
	};
	const restartConfirmation = (input: WorkbenchTerminalMachineInput): ActionConfirmation => {
		const program = programOf(input);
		return {
			appearsOnItsOwn: true,
			cancelLabel: workbenchMessages.panelCancel,
			confirmLabel: workbenchMessages.machineRestart,
			defaultAnswer: 'confirm',
			description:
				program === ''
					? workbenchMessages.machineRestartStopsProgram
					: { ...workbenchMessages.machineRestartStops, values: { program } },
			risk: 'destructive',
			title:
				input.machine === LOCAL
					? workbenchMessages.machineRestartTitleHere
					: { ...workbenchMessages.machineRestartTitle, values: { machine: input.machineName } },
		};
	};
	// A terminal that runs nothing changes without asking, and only the authority can tell. When it
	// runs something, the confirmed Action asks, because this one has already sent its change.
	const changeTerminal = async (
		context: ActionExecutionContext,
		input: WorkbenchTerminalMachineInput,
	): Promise<ActionResult<void>> => {
		const result = await authority.change(context, {
			level: terminalLevel(input),
			machine: input.machine,
			type: 'machine-set',
			whenIdle: true,
		});
		if (result.kind !== 'blocked' || result.code !== 'confirmation-required') return result;
		typedRuntime.execute(WORKBENCH_ACTION_IDS.setTerminalMachineConfirmed, input, {
			scope,
			source: context.source,
			target: { id: input.panelId, type: 'panel' },
		});
		return { kind: 'unchanged' };
	};
	return [
		typedRuntime.register(
			scope,
			defineAction({
				category: { id: 'projects', title: workbenchMessages.actionCategoryProjects },
				execution: {
					concurrency: 'serialize',
					concurrencyKey: (input) => input.workspaceId,
					mode: 'foreground',
				},
				getAvailability: enabled,
				handler: {
					execute: (context, input) =>
						changeWorkspaceMachine(context, input, {
							authority,
							leaveWorkspaces,
							machineMove,
							otherMachines,
							projectWorkspaceRuntime,
						}),
				},
				id: WORKBENCH_ACTION_IDS.setWorkspaceMachine,
				input: workbenchWorkspaceMachineInput,
				title: workbenchMessages.machineChange,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: { id: 'tabs', title: workbenchTabMessages.actionCategoryTabs },
				execution: {
					concurrency: 'serialize',
					concurrencyKey: (input) => `${input.terminalContextId}:${input.tabId}`,
					mode: 'foreground',
				},
				getAvailability: enabled,
				handler: {
					execute: (context, input) =>
						authority.change(context, {
							level: {
								kind: 'tab',
								tabId: input.tabId,
								terminalContextId: input.terminalContextId,
							},
							machine: input.machine,
							type: 'machine-set',
							whenIdle: false,
						}),
				},
				id: WORKBENCH_ACTION_IDS.setTabMachine,
				input: workbenchTabMachineInput,
				title: workbenchMessages.machineChange,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: { id: 'panels', title: workbenchMessages.actionCategoryPanels },
				execution: terminalExecution,
				getAvailability: enabled,
				handler: { execute: changeTerminal },
				id: WORKBENCH_ACTION_IDS.setTerminalMachine,
				input: workbenchTerminalMachineInput,
				title: workbenchMessages.machineChange,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: { id: 'panels', title: workbenchMessages.actionCategoryPanels },
				confirmation: restartConfirmation,
				execution: terminalExecution,
				getAvailability: enabled,
				handler: {
					execute: (context, input) =>
						authority.change(context, {
							level: terminalLevel(input),
							machine: input.machine,
							type: 'machine-set',
							whenIdle: false,
						}),
				},
				id: WORKBENCH_ACTION_IDS.setTerminalMachineConfirmed,
				input: workbenchTerminalMachineInput,
				title: workbenchMessages.machineChange,
			}),
		),
		...(webContents === undefined
			? []
			: [
					typedRuntime.register(
						scope,
						defineAction({
							category: { id: 'web-page', title: webPageMessages.category },
							// The changes of one page run one at a time, in the order chosen.
							execution: {
								concurrency: 'serialize',
								concurrencyKey: (input) => input.contentId,
								mode: 'foreground',
							},
							getAvailability: (_context, input) =>
								findWorkbenchWebPage(projectWorkspaceRuntime, input.contentId) === null
									? { kind: 'hidden' }
									: enabled(),
							handler: {
								execute: (context, { contentId, machine }) => {
									const page = findWorkbenchWebPage(projectWorkspaceRuntime, contentId);
									if (page === null) return { code: 'scope-changed', kind: 'blocked' };
									if (page.content.machine === machine) return { kind: 'unchanged' };
									return movePageConfirmingLeave(
										projectWorkspaceRuntime,
										webContents,
										contentId,
										context.signal,
										(leaveConfirmed) =>
											webContents.setMachine(context, { contentId, leaveConfirmed, machine }),
									);
								},
							},
							id: WORKBENCH_ACTION_IDS.setWebPageMachine,
							input: workbenchWebPageMachineInput,
							title: workbenchMessages.machineChange,
						}),
					),
				]),
	];
}
