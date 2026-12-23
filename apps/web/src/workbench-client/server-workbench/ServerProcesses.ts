import {
	WORKBENCH_PROTOCOL_VERSION,
	parseWorkbenchRequest,
	type WorkbenchResponse,
} from '@orchbee/workbench-client-protocol';

import type {
	WorkbenchPortsReport,
	WorkbenchProcessEnd,
	WorkbenchProcessReference,
	WorkbenchProcesses,
	WorkbenchProcessesContentOpened,
	WorkbenchProcessesFailure,
	WorkbenchProcessesReading,
} from '../../workbench';
import type { ServerConnection } from '../server-connection';
import { createWorkbenchRequestId } from './createWorkbenchRequestId';
import { handOverServerWorkbenchAction } from './handOverServerWorkbenchAction';
import { readServerWorkbenchAction } from './readServerWorkbenchAction';
import { ServerProcessesReading } from './ServerProcessesReading';
import type { ServerWorkbenchSession } from './ServerWorkbenchSession';
import { serverWorkbenchResult } from './serverWorkbenchResult';

type ProcessesAction =
	| {
			readonly endTerminal?: true;
			readonly kind: 'end-process';
			readonly machine: string;
			readonly process: WorkbenchProcessReference;
	  }
	| {
			readonly endTerminal?: true;
			readonly kind: 'stop-service';
			readonly machine: string;
			readonly port: number;
			readonly process: WorkbenchProcessReference;
	  }
	| {
			readonly kind: 'forward' | 'unforward';
			readonly machine: string;
			readonly port: number;
	  };
type ProcessesOutcome = Extract<
	WorkbenchResponse,
	{ readonly kind: 'workbench.processes.result' }
>['outcome'];

/**
 * The Server waits up to 10 seconds for a remote machine's reading, as long again for the end it
 * asks for, and then to see the program gone.
 */
const REPLY_MILLISECONDS = 30_000;

/**
 * What runs in the Session's terminals, asked of a Session whose handshake lists
 * `workbench-processes`: the two readings of `workbench.processes`, its actions on a service, a
 * process or a port, and the commands of the page that shows them.
 */
export class ServerProcesses implements WorkbenchProcesses {
	readonly #session: Pick<ServerWorkbenchSession, 'ask' | 'snapshot' | 'submit'>;
	readonly #ports: ServerProcessesReading<'ports'>;
	readonly #processes: ServerProcessesReading<'processes'>;
	readonly #portsAlone: WorkbenchProcessesReading<WorkbenchPortsReport>;
	readonly #portsWithOthers: WorkbenchProcessesReading<WorkbenchPortsReport>;
	readonly processes: WorkbenchProcesses['processes'];

	constructor(
		connection: Pick<ServerConnection, 'subscribe'>,
		session: Pick<ServerWorkbenchSession, 'ask' | 'snapshot' | 'submit'>,
	) {
		this.#session = session;
		const { sessionId } = session.snapshot;
		const ports = new ServerProcessesReading({
			connection,
			sessionId,
			take: (report) => (report.view === 'ports' ? report : null),
			view: 'ports',
		});
		const processes = new ServerProcessesReading({
			connection,
			sessionId,
			take: (report) => (report.view === 'processes' ? report : null),
			view: 'processes',
		});
		this.#ports = ports;
		this.#processes = processes;
		this.#portsAlone = {
			getSnapshot: ports.getSnapshot,
			subscribe: (listener) => ports.read(listener, false),
		};
		this.#portsWithOthers = {
			getSnapshot: ports.getSnapshot,
			subscribe: (listener) => ports.read(listener, true),
		};
		this.processes = {
			getSnapshot: processes.getSnapshot,
			subscribe: (listener) => processes.read(listener, false),
		};
	}

	ports: WorkbenchProcesses['ports'] = ({ others }) =>
		others ? this.#portsWithOthers : this.#portsAlone;

	open: WorkbenchProcesses['open'] = async (context, { view, workspaceId }) =>
		serverWorkbenchResult<WorkbenchProcessesContentOpened>(
			context,
			await this.#session.submit(() =>
				handOverServerWorkbenchAction(
					context,
					readServerWorkbenchAction({
						kind: 'content.processes.open',
						raised: true,
						view,
						workspaceId,
					}),
				),
			),
			(outcome) =>
				outcome.kind === 'processes-content-opened'
					? {
							kind: 'completed',
							value: {
								contentId: outcome.contentId,
								panelId: outcome.panelId,
								tabId: outcome.tabId,
								terminalContextId: outcome.terminalContextId,
							},
						}
					: { failure: { code: 'unexpected-outcome' }, kind: 'failed' },
		);

	turn: WorkbenchProcesses['turn'] = async (context, { contentId, view }) =>
		serverWorkbenchResult<void>(
			context,
			await this.#session.submit(() =>
				handOverServerWorkbenchAction(
					context,
					readServerWorkbenchAction({ contentId, kind: 'content.processes.update', view }),
				),
			),
			(outcome) =>
				outcome.kind === 'processes-content-updated'
					? { kind: 'completed' }
					: { failure: { code: 'unexpected-outcome' }, kind: 'failed' },
		);

	stopService: WorkbenchProcesses['stopService'] = async ({
		endTerminal,
		machine,
		port,
		process,
	}) =>
		processEnd(
			await this.#ask({
				kind: 'stop-service',
				machine,
				port,
				process,
				...(endTerminal ? { endTerminal: true } : {}),
			}),
		);

	endProcess: WorkbenchProcesses['endProcess'] = async ({ endTerminal, machine, process }) =>
		processEnd(
			await this.#ask({
				kind: 'end-process',
				machine,
				process,
				...(endTerminal ? { endTerminal: true } : {}),
			}),
		);

	forward: WorkbenchProcesses['forward'] = async ({ machine, port }) => {
		const outcome = await this.#ask({ kind: 'forward', machine, port });
		return outcome?.kind === 'forwarded'
			? { kind: 'done', value: { localPort: outcome.forward.localPort } }
			: { kind: 'failed', reason: failureOf(outcome) };
	};

	unforward: WorkbenchProcesses['unforward'] = async ({ machine, port }) => {
		const outcome = await this.#ask({ kind: 'unforward', machine, port });
		return outcome?.kind === 'unforwarded'
			? { kind: 'done', value: undefined }
			: { kind: 'failed', reason: failureOf(outcome) };
	};

	reopenClosed(): void {
		this.#ports.reopenClosed();
		this.#processes.reopenClosed();
	}

	dispose(): void {
		this.#ports.dispose();
		this.#processes.dispose();
	}

	/** Asks once; null where no answer came, as when the Session ended or the answer was lost. */
	async #ask(action: ProcessesAction): Promise<ProcessesOutcome | null> {
		const requestId = createWorkbenchRequestId();
		const answer = await this.#session.ask(
			parseWorkbenchRequest({
				action,
				kind: 'workbench.processes',
				protocolVersion: WORKBENCH_PROTOCOL_VERSION,
				requestId,
				sessionId: this.#session.snapshot.sessionId,
			}),
			REPLY_MILLISECONDS,
		);
		return answer.kind === 'answered' &&
			answer.response.kind === 'workbench.processes.result' &&
			answer.response.requestId === requestId
			? answer.response.outcome
			: null;
	}
}

function processEnd(outcome: ProcessesOutcome | null): WorkbenchProcessEnd {
	return outcome?.kind === 'ended'
		? { kind: 'done', value: { ending: outcome.ending === true } }
		: { kind: 'failed', reason: failureOf(outcome) };
}

function failureOf(outcome: ProcessesOutcome | null): WorkbenchProcessesFailure {
	return outcome?.kind === 'failed' ? outcome.reason : 'lost';
}
