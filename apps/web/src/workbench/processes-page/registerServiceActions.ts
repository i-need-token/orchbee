import {
	defineAction,
	type ActionAvailability,
	type ActionDisposable,
	type ActionMessageDescriptor,
	type ActionResult,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { processesPageMessages } from '@orchbee/i18n';

import {
	WORKBENCH_ACTION_IDS,
	workbenchPortInput,
	workbenchProcessInput,
	workbenchServiceInPageInput,
	workbenchServiceInput,
	workbenchServiceOpeningInput,
	type WorkbenchActionCatalog,
	type WorkbenchPortInput,
	type WorkbenchProcessInput,
	type WorkbenchServiceInput,
} from '../actions/workbench-action-ids';
import type { WorkbenchNamedTerminal } from '../model/nameWorkbenchTerminals';
import type {
	WorkbenchPortForward,
	WorkbenchProcess,
	WorkbenchProcessEnd,
	WorkbenchProcesses,
	WorkbenchProcessesMachine,
	WorkbenchService,
	WorkbenchTerminalProcesses,
} from '../types/workbench-processes';
import { portActivityKey, processActivityKey } from './activity-keys';
import { localAddress, serviceAddress } from './service-address';
import type { OpenWebPageAddress } from '../web-pages/createWebPageAddressOpening';
import type { OpenTerminalPage } from '../web-pages/FloatingPageOpener';
import type { WorkbenchProcessesActivity } from './WorkbenchProcessesActivity';

interface RegisterServiceActionsOptions {
	readonly activity: WorkbenchProcessesActivity;
	readonly clipboard: Pick<Clipboard, 'writeText'>;
	/** Opens an address in the system browser; absent where the window has no way to. */
	readonly openExternal: ((url: string) => void) | undefined;
	/** Opens an address in a page of the layout; null where the window shows no pages. */
	readonly openInPage: OpenWebPageAddress | null;
	/** Shows the page of an address a terminal serves; null where the window shows no pages. */
	readonly openPage: OpenTerminalPage | null;
	readonly processes: WorkbenchProcesses;
	readonly scope: ActionScope;
	/** Every terminal of the Session by the name the person finds it by. */
	readonly terminals: () => readonly WorkbenchNamedTerminal[];
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
}

const LOCAL = 'local';
const CATEGORY = { id: 'processes-page', title: processesPageMessages.title };
const ENABLED: ActionAvailability = { kind: 'enabled' };
const DISABLED: ActionAvailability = { kind: 'disabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };
const COMPLETED: ActionResult<void> = { kind: 'completed' };
/** What the row showed has ended meanwhile. */
const SCOPE_CHANGED: ActionResult<void> = { code: 'scope-changed', kind: 'blocked' };
const UNSUPPORTED: ActionResult<void> = { kind: 'unsupported' };

/** Whether a report's words about a machine are from before, as it cannot be reached. */
function away(machines: readonly WorkbenchProcessesMachine[], machine: string): boolean {
	return machines.some((each) => each.machine === machine && each.state.kind === 'unreachable');
}

/**
 * What a person does with a service, a port or a process of a terminal. Each acts on what the latest
 * report lists under that very identity, so that nothing acts on a program that took over a port or
 * a process's number since the row was drawn, and on nothing of a machine that cannot be reached.
 * A service opens as a page on its own machine, in the Workspace it is asked for or the one the
 * window shows, or in a page that offers it, else in the system browser, which reaches another
 * machine's port once this computer serves it too. Stopping one ends what serves the port and leaves
 * its terminal, and asks only where the terminal ends with it; ending a process always asks, as it
 * may hold what nobody saved. How a stop, an end or a forward goes shows on its row, so the window
 * says nothing else of it.
 */
export function registerServiceActions({
	activity,
	clipboard,
	openExternal,
	openInPage,
	openPage,
	processes,
	scope,
	terminals,
	typedRuntime,
}: RegisterServiceActionsOptions): readonly ActionDisposable[] {
	const ports = processes.ports({ others: false });
	const serviceOf = (input: WorkbenchServiceInput): WorkbenchService | null =>
		ports
			.getSnapshot()
			?.services.find(
				({ machine, port, process }) =>
					machine === input.machine &&
					port === input.port &&
					process.pid === input.pid &&
					process.created === input.created,
			) ?? null;
	const portAway = (machine: string): boolean => away(ports.getSnapshot()?.machines ?? [], machine);
	const forwardOf = (input: WorkbenchPortInput): WorkbenchPortForward | null =>
		ports
			.getSnapshot()
			?.forwards.find(({ machine, port }) => machine === input.machine && port === input.port) ??
		null;
	const processOf = (
		input: WorkbenchProcessInput,
	): {
		readonly process: WorkbenchProcess;
		readonly terminal: WorkbenchTerminalProcesses;
	} | null => {
		for (const terminal of processes.processes.getSnapshot()?.terminals ?? []) {
			if (terminal.machine !== input.machine) continue;
			const process = terminal.processes.find(
				(each) => each.process.pid === input.pid && each.process.created === input.created,
			);
			if (process !== undefined) return { process, terminal };
		}
		return null;
	};
	const placeOf = (
		presentationId: string,
	): { readonly name: string; readonly workspace: string } => {
		const terminal = terminals().find(
			({ destination }) => destination.presentationId === presentationId,
		);
		return {
			name: terminal?.name ?? '',
			workspace: terminal?.destination.workspaceName ?? '',
		};
	};
	const underWay = (key: string): boolean => activity.getSnapshot().get(key)?.kind === 'pending';
	/** Whether a service on its machine can be acted on now. */
	const serviceAvailability = (input: WorkbenchServiceInput): ActionAvailability => {
		if (serviceOf(input) === null) return HIDDEN;
		return portAway(input.machine) || underWay(processActivityKey(input)) ? DISABLED : ENABLED;
	};
	const ended = (
		key: string,
		request: 'end' | 'stop',
		end: WorkbenchProcessEnd,
	): ActionResult<void> => {
		if (end.kind === 'done') {
			activity.awaitLeaving(key, request);
			return COMPLETED;
		}
		if (end.reason === 'gone') {
			activity.settle(key);
			return COMPLETED;
		}
		activity.fail(key, request, end.reason);
		return { failure: { code: end.reason }, kind: 'failed' };
	};
	/** Serves a machine's port here, or answers with where it is served; null where it cannot be. */
	const forward = async (input: WorkbenchPortInput): Promise<number | null> => {
		const known = forwardOf(input);
		if (known !== null) return known.localPort;
		const key = portActivityKey(input);
		activity.begin(key, 'forward');
		const answer = await processes.forward(input);
		if (answer.kind === 'failed') {
			activity.fail(key, 'forward', answer.reason);
			return null;
		}
		activity.settle(key);
		return answer.value.localPort;
	};
	const NOT_FORWARDED: ActionResult<void> = {
		failure: { code: 'port-not-forwarded' },
		kind: 'failed',
	};
	const openInSystemBrowser = async (
		open: (url: string) => void,
		service: WorkbenchService,
	): Promise<ActionResult<void>> => {
		if (service.machine === LOCAL) {
			open(serviceAddress(service));
			return COMPLETED;
		}
		const localPort = await forward(service);
		if (localPort === null) return NOT_FORWARDED;
		open(localAddress(localPort));
		return COMPLETED;
	};
	const serviceExecution = {
		concurrency: 'reject-duplicate',
		concurrencyKey: (input: WorkbenchServiceInput) =>
			`${portActivityKey(input)} ${processActivityKey(input)}`,
		mode: 'foreground',
	} as const;
	const portExecution = {
		concurrency: 'reject-duplicate',
		concurrencyKey: (input: WorkbenchPortInput) => portActivityKey(input),
		mode: 'foreground',
	} as const;
	const processExecution = {
		concurrency: 'reject-duplicate',
		concurrencyKey: (input: WorkbenchProcessInput) => processActivityKey(input),
		mode: 'foreground',
	} as const;

	return [
		typedRuntime.register(
			scope,
			defineAction({
				category: CATEGORY,
				execution: serviceExecution,
				getAvailability: (_context, input) =>
					openPage === null && openExternal === undefined ? HIDDEN : serviceAvailability(input),
				handler: {
					execute: async (context, input) => {
						const service = serviceOf(input);
						if (service === null) return SCOPE_CHANGED;
						if (openPage !== null) {
							const { machine, presentationId } = service;
							const { workspaceId } = input;
							const url = serviceAddress(service);
							return openPage(context, { machine, presentationId, url, workspaceId });
						}
						if (openExternal === undefined) return UNSUPPORTED;
						context.markCommitted();
						return openInSystemBrowser(openExternal, service);
					},
				},
				id: WORKBENCH_ACTION_IDS.openService,
				input: workbenchServiceOpeningInput,
				title: processesPageMessages.open,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: CATEGORY,
				// A second press while the page moves to the service's machine opens nothing twice.
				execution: {
					concurrency: 'reject-duplicate',
					concurrencyKey: ({ contentId }) => contentId,
					mode: 'foreground',
				},
				getAvailability: (_context, input) =>
					openInPage === null ? HIDDEN : serviceAvailability(input),
				handler: {
					execute: (context, input) => {
						const service = serviceOf(input);
						if (service === null || openInPage === null) return SCOPE_CHANGED;
						return openInPage(context, {
							contentId: input.contentId,
							machine: service.machine,
							url: serviceAddress(service),
						});
					},
				},
				id: WORKBENCH_ACTION_IDS.openServiceInPage,
				input: workbenchServiceInPageInput,
				title: processesPageMessages.open,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: CATEGORY,
				execution: serviceExecution,
				getAvailability: (_context, input) =>
					openExternal === undefined ? HIDDEN : serviceAvailability(input),
				handler: {
					execute: async (context, input) => {
						const service = serviceOf(input);
						if (service === null || openExternal === undefined) return SCOPE_CHANGED;
						context.markCommitted();
						return openInSystemBrowser(openExternal, service);
					},
				},
				id: WORKBENCH_ACTION_IDS.openServiceInSystemBrowser,
				input: workbenchServiceInput,
				title: processesPageMessages.openInSystemBrowser,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: CATEGORY,
				execution: serviceExecution,
				getAvailability: (_context, input) => (serviceOf(input) === null ? HIDDEN : ENABLED),
				handler: {
					execute: async (context, input) => {
						const service = serviceOf(input);
						if (service === null) return SCOPE_CHANGED;
						const forwarded = forwardOf(service);
						context.markCommitted();
						await clipboard.writeText(
							forwarded === null ? serviceAddress(service) : localAddress(forwarded.localPort),
						);
						return COMPLETED;
					},
				},
				id: WORKBENCH_ACTION_IDS.copyServiceAddress,
				input: workbenchServiceInput,
				title: processesPageMessages.copyAddress,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: CATEGORY,
				confirmation: (input) => {
					const service = serviceOf(input);
					return service?.endsTerminal !== true
						? null
						: {
								confirmLabel: processesPageMessages.stop,
								description: {
									...processesPageMessages.stopQuestion,
									values: {
										command: service.command,
										terminal: placeOf(service.presentationId).name,
									},
								},
								risk: 'destructive',
								title: processesPageMessages.stopTitle,
								watch: (withdraw) =>
									ports.subscribe(() => {
										if (serviceOf(input) === null) withdraw();
									}),
							};
				},
				execution: serviceExecution,
				getAvailability: (_context, input) => serviceAvailability(input),
				handler: {
					execute: async (context, input) => {
						const service = serviceOf(input);
						if (service === null) return SCOPE_CHANGED;
						const { endsTerminal, machine, port, process } = service;
						const key = processActivityKey(input);
						context.markCommitted();
						activity.begin(key, 'stop');
						const end = await processes.stopService({
							endTerminal: endsTerminal === true,
							machine,
							port,
							process,
						});
						return ended(key, 'stop', end);
					},
				},
				id: WORKBENCH_ACTION_IDS.stopService,
				input: workbenchServiceInput,
				title: processesPageMessages.stop,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: CATEGORY,
				execution: portExecution,
				getAvailability: (_context, input) => {
					if (input.machine === LOCAL || forwardOf(input) !== null) return HIDDEN;
					return portAway(input.machine) || underWay(portActivityKey(input)) ? DISABLED : ENABLED;
				},
				handler: {
					execute: async (context, input) => {
						context.markCommitted();
						return (await forward(input)) === null ? NOT_FORWARDED : COMPLETED;
					},
				},
				id: WORKBENCH_ACTION_IDS.forwardPort,
				input: workbenchPortInput,
				title: processesPageMessages.forward,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: CATEGORY,
				execution: portExecution,
				getAvailability: (_context, input) => {
					if (forwardOf(input) === null) return HIDDEN;
					return underWay(portActivityKey(input)) ? DISABLED : ENABLED;
				},
				handler: {
					execute: async (context, input) => {
						const key = portActivityKey(input);
						context.markCommitted();
						activity.begin(key, 'stop-forwarding');
						const answer = await processes.unforward(input);
						if (answer.kind === 'done' || answer.reason === 'gone') {
							activity.settle(key);
							return COMPLETED;
						}
						activity.fail(key, 'stop-forwarding', answer.reason);
						return { failure: { code: answer.reason }, kind: 'failed' };
					},
				},
				id: WORKBENCH_ACTION_IDS.stopForwardingPort,
				input: workbenchPortInput,
				title: processesPageMessages.stopForwarding,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: CATEGORY,
				execution: processExecution,
				getAvailability: (_context, input) => (processOf(input) === null ? HIDDEN : ENABLED),
				handler: {
					execute: async (context, input) => {
						const found = processOf(input);
						if (found === null) return SCOPE_CHANGED;
						context.markCommitted();
						await clipboard.writeText(found.process.command);
						return COMPLETED;
					},
				},
				id: WORKBENCH_ACTION_IDS.copyProcessCommand,
				input: workbenchProcessInput,
				title: processesPageMessages.copyCommand,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: CATEGORY,
				confirmation: (input) => {
					const found = processOf(input);
					if (found === null) return null;
					const { process, terminal } = found;
					const { name, workspace } = placeOf(terminal.presentationId);
					let description: ActionMessageDescriptor = {
						...processesPageMessages.endQuestion,
						values: { terminal: name, workspace },
					};
					if (process.endsTerminal === true) {
						description = {
							...processesPageMessages.endEndsTerminal,
							values: { terminal: name },
						};
					} else if (process.agent === true) description = processesPageMessages.endAgent;
					return {
						confirmLabel: processesPageMessages.end,
						description,
						risk: 'destructive',
						title: { ...processesPageMessages.endTitle, values: { program: process.program } },
						watch: (withdraw) =>
							processes.processes.subscribe(() => {
								if (processOf(input) === null) withdraw();
							}),
					};
				},
				execution: processExecution,
				getAvailability: (_context, input) => {
					if (processOf(input) === null) return HIDDEN;
					return away(processes.processes.getSnapshot()?.machines ?? [], input.machine) ||
						underWay(processActivityKey(input))
						? DISABLED
						: ENABLED;
				},
				handler: {
					execute: async (context, input) => {
						const found = processOf(input);
						if (found === null) return SCOPE_CHANGED;
						const { endsTerminal, process } = found.process;
						const key = processActivityKey(input);
						context.markCommitted();
						activity.begin(key, 'end');
						const end = await processes.endProcess({
							endTerminal: endsTerminal === true,
							machine: input.machine,
							process,
						});
						return ended(key, 'end', end);
					},
				},
				id: WORKBENCH_ACTION_IDS.endProcess,
				input: workbenchProcessInput,
				title: processesPageMessages.end,
			}),
		),
	];
}
