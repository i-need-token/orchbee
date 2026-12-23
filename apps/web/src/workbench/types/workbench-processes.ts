import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import type { WorkbenchResponse } from '@orchbee/workbench-client-protocol';

/** As the authority's context: what a command may read of its Action, and its commit point. */
type ProcessesContext = Pick<ActionExecutionContext, 'markCommitted' | 'signal'>;

type ProcessesOutcome = Extract<
	WorkbenchResponse,
	{ readonly kind: 'workbench.processes.result' }
>['outcome'];
type ProcessesReport = Extract<ProcessesOutcome, { readonly kind: 'current' }>['report'];

/** The services, the forwarded ports and, while somebody asks for them, the other holders of a port. */
export type WorkbenchPortsReport = Extract<ProcessesReport, { readonly view: 'ports' }>;
/** The processes of each terminal. */
export type WorkbenchProcessesReport = Extract<ProcessesReport, { readonly view: 'processes' }>;
/** Which of the two the page shows, as every window that shows it does. */
export type WorkbenchProcessesView = ProcessesReport['view'];
/** How current what a report lists of one machine is. */
export type WorkbenchProcessesMachine = ProcessesReport['machines'][number];
/** A program in a terminal that listens on a port, with the command that started it. */
export type WorkbenchService = WorkbenchPortsReport['services'][number];
/** A program that holds a port and is no service. */
export type WorkbenchPortHolder = NonNullable<WorkbenchPortsReport['others']>[number];
/** A port of another machine that this computer serves too. */
export type WorkbenchPortForward = WorkbenchPortsReport['forwards'][number];
export type WorkbenchTerminalProcesses = WorkbenchProcessesReport['terminals'][number];
export type WorkbenchProcess = WorkbenchTerminalProcesses['processes'][number];
/** A process's identifier and when it was created, which together name no other process. */
export type WorkbenchProcessReference = WorkbenchProcess['process'];

/**
 * Why an action on a service, a process or a port did not happen: the Session's own reason, or `lost`
 * where its answer never came.
 */
export type WorkbenchProcessesFailure =
	| Extract<ProcessesOutcome, { readonly kind: 'failed' }>['reason']
	| 'lost';

export type WorkbenchProcessesAnswer<Value> =
	| { readonly kind: 'done'; readonly value: Value }
	| { readonly kind: 'failed'; readonly reason: WorkbenchProcessesFailure };

/** `ending` where what was told to end still runs. */
export type WorkbenchProcessEnd = WorkbenchProcessesAnswer<{ readonly ending: boolean }>;

/** One reading, kept current while somebody subscribes to it and closed shortly after. */
export interface WorkbenchProcessesReading<Report> {
	/** The latest report; null until the first arrives. */
	getSnapshot(): Report | null;
	subscribe(listener: () => void): () => void;
}

/** Where the page opened, or stood already. */
export interface WorkbenchProcessesContentOpened {
	readonly contentId: string;
	readonly panelId: string;
	readonly tabId: string;
	readonly terminalContextId: string;
}

/**
 * What runs in the Session's terminals on every machine, where the Session lists it, and the page that
 * shows it. A machine is `local` for the computer the Session runs on, else a saved machine.
 */
export interface WorkbenchProcesses {
	/** Opens the page of a Workspace in its floating window, or answers with the one it has. */
	open(
		context: ProcessesContext,
		page: { readonly view: WorkbenchProcessesView; readonly workspaceId: string },
	): Promise<ActionResult<WorkbenchProcessesContentOpened>>;
	/** Turns a page to its other category, for every window that shows it. */
	turn(
		context: ProcessesContext,
		page: { readonly contentId: string; readonly view: WorkbenchProcessesView },
	): Promise<ActionResult<void>>;
	/** The ports; `others` reads the other holders of a port too, which costs more. */
	ports(options: { readonly others: boolean }): WorkbenchProcessesReading<WorkbenchPortsReport>;
	readonly processes: WorkbenchProcessesReading<WorkbenchProcessesReport>;
	/** Ends what serves `port`, and what only runs it; `endTerminal` where the terminal ends with it. */
	stopService(service: {
		readonly endTerminal: boolean;
		readonly machine: string;
		readonly port: number;
		readonly process: WorkbenchProcessReference;
	}): Promise<WorkbenchProcessEnd>;
	endProcess(process: {
		readonly endTerminal: boolean;
		readonly machine: string;
		readonly process: WorkbenchProcessReference;
	}): Promise<WorkbenchProcessEnd>;
	/** Serves a machine's port on this computer, and answers with the port it got here. */
	forward(port: {
		readonly machine: string;
		readonly port: number;
	}): Promise<WorkbenchProcessesAnswer<{ readonly localPort: number }>>;
	unforward(port: {
		readonly machine: string;
		readonly port: number;
	}): Promise<WorkbenchProcessesAnswer<void>>;
}
