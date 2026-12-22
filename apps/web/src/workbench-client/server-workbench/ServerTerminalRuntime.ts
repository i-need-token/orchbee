import {
	WORKBENCH_PROTOCOL_VERSION,
	parseWorkbenchRequest,
	type WorkbenchResponse,
} from '@orchbee/workbench-client-protocol';

import {
	decodeWorkbenchResponse,
	encodeWorkbenchRequest,
	type ServerConnection,
	type ServerSubscription,
} from '../server-connection';
import { createWorkbenchRequestId } from './createWorkbenchRequestId';

type TerminalRuntimeOutcome = Extract<
	WorkbenchResponse,
	{ readonly kind: 'workbench.terminal-runtime.result' }
>['outcome'];
type CurrentRuntime = Extract<TerminalRuntimeOutcome, { readonly kind: 'current' }>['runtime'];
/**
 * `serving`, `reconnecting` while the Server replaces a lost Worker, or `given-up` once its attempts
 * failed, until a later one succeeds.
 */
export type ServerTerminalRuntimeState = CurrentRuntime['state'];
/**
 * Why a machine's remote node serves none of the Session's terminals: `reconnecting` while the
 * Server reaches it again, `disconnected` while a person disconnected the machine, `given-up`,
 * `updating` while Orchbee is installed there, `needs-update` while its Orchbee is older and nothing
 * installs it by itself, `local-needs-update` while it is newer than this computer's,
 * `held-by-session` while another local Session of an older version keeps this computer's machine
 * connections, or `hub-elevated` while an Orchbee running as administrator on this computer keeps
 * them.
 */
export type ServerTerminalMachineState = NonNullable<CurrentRuntime['machines']>[number]['state'];
/**
 * The other local Session that keeps this computer's machine connections while a machine is
 * `held-by-session`: the version it runs, and its name where the hub can name it.
 */
export interface ServerTerminalHolder {
	readonly session: string | null;
	readonly version: string;
}
/**
 * The machine whose remote node ran a terminal it stopped for good, and why: `reclaimed` by its
 * person, or `removed` from the Session.
 */
export type ServerTerminalStop = Pick<
	NonNullable<CurrentRuntime['stops']>[number],
	'machine' | 'reason'
>;

const NO_MACHINES: ReadonlyMap<string, ServerTerminalMachineState> = new Map();
/** Each `held-by-session` machine, to the Session that holds it. */
const NO_HOLDERS: ReadonlyMap<string, ServerTerminalHolder> = new Map();
/** Each Presentation a machine stopped for good, to that stop. */
const NO_STOPS: ReadonlyMap<string, ServerTerminalStop> = new Map();

/** A stream the Server closed opens again after this long. */
const REOPEN_MILLISECONDS = 2000;

interface ServerTerminalRuntimeOptions {
	readonly connection: Pick<ServerConnection, 'subscribe'>;
	readonly sessionId: string;
}

/**
 * The Session's terminal-runtime state, read over one `workbench.terminal-runtime` State stream that
 * this window holds while it is connected; only a Server whose handshake lists the capability is
 * asked. A later revision replaces the state shown, and every frame names the machines whose remote
 * node serves no terminal and the Presentations a machine stopped for good, which change without a
 * new revision. While no stream answers, the state is `serving` and no machine or stop is named, so
 * each terminal keeps its own recovery as it would without the read.
 */
export class ServerTerminalRuntime {
	readonly #connection: ServerTerminalRuntimeOptions['connection'];
	readonly #listeners = new Set<() => void>();
	readonly #sessionId: string;
	#disposed = false;
	#observation: ServerSubscription | null = null;
	#reopen: ReturnType<typeof setTimeout> | null = null;
	/** The revision the open stream last answered with; a reopened stream starts again. */
	#revision: bigint | null = null;
	#state: ServerTerminalRuntimeState = 'serving';
	#machines = NO_MACHINES;
	#holders = NO_HOLDERS;
	#stops = NO_STOPS;

	constructor({ connection, sessionId }: ServerTerminalRuntimeOptions) {
		this.#connection = connection;
		this.#sessionId = sessionId;
		this.#observe();
	}

	getSnapshot = (): ServerTerminalRuntimeState => this.#state;

	/** Why `machine`'s remote node serves none of the Session's terminals, or null while it serves. */
	getMachineState = (machine: string): ServerTerminalMachineState | null =>
		this.#machines.get(machine) ?? null;

	/**
	 * The Session that keeps the machine connections while `machine` is `held-by-session`, or null.
	 * The same object answers until the holder changes.
	 */
	getHolder = (machine: string): ServerTerminalHolder | null => this.#holders.get(machine) ?? null;

	/** How a machine stopped `presentationId`'s terminal for good, or null while none did. */
	getStop = (presentationId: string): ServerTerminalStop | null =>
		this.#stops.get(presentationId) ?? null;

	subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	};

	dispose(): void {
		this.#disposed = true;
		if (this.#reopen !== null) clearTimeout(this.#reopen);
		this.#reopen = null;
		this.#observation?.close();
		this.#observation = null;
		this.#listeners.clear();
	}

	#set(
		state: ServerTerminalRuntimeState,
		machines: ReadonlyMap<string, ServerTerminalMachineState>,
		holders: ReadonlyMap<string, ServerTerminalHolder>,
		stops: ReadonlyMap<string, ServerTerminalStop>,
	): void {
		if (this.#disposed) return;
		// A holder that names what the shown one does keeps the shown object.
		const kept = new Map(
			[...holders].map(([machine, holder]) => {
				const shown = this.#holders.get(machine);
				const same = shown?.version === holder.version && shown.session === holder.session;
				return [machine, same ? shown : holder] as const;
			}),
		);
		const machinesChanged =
			machines.size !== this.#machines.size ||
			[...machines].some(([machine, named]) => this.#machines.get(machine) !== named) ||
			kept.size !== this.#holders.size ||
			[...kept].some(([machine, holder]) => this.#holders.get(machine) !== holder);
		const stopsChanged =
			stops.size !== this.#stops.size ||
			[...stops].some(([presentationId, stop]) => {
				const shown = this.#stops.get(presentationId);
				return shown?.machine !== stop.machine || shown.reason !== stop.reason;
			});
		if (state === this.#state && !machinesChanged && !stopsChanged) return;
		this.#state = state;
		this.#machines = machines;
		this.#holders = kept;
		this.#stops = stops;
		for (const listener of this.#listeners) listener();
	}

	#adopt(record: Uint8Array, requestId: string): void {
		let response: WorkbenchResponse;
		try {
			response = decodeWorkbenchResponse(record);
		} catch {
			return;
		}
		if (response.kind !== 'workbench.terminal-runtime.result' || response.requestId !== requestId) {
			return;
		}
		if (response.outcome.kind !== 'current') {
			this.#set('serving', NO_MACHINES, NO_HOLDERS, NO_STOPS);
			return;
		}
		const { machines = [], revision, state, stops = [] } = response.outcome.runtime;
		// A change of the machines or stops alone keeps the revision, so each frame names them as
		// they stand.
		const named = new Map(machines.map((entry) => [entry.machine, entry.state] as const));
		const holders = new Map(
			machines.flatMap(({ holder, machine }) =>
				holder === undefined
					? []
					: [[machine, { session: holder.session ?? null, version: holder.version }] as const],
			),
		);
		const stopped = new Map(
			stops.map(
				({ machine, presentationId, reason }) => [presentationId, { machine, reason }] as const,
			),
		);
		if (this.#revision !== null && BigInt(revision) <= this.#revision) {
			this.#set(this.#state, named, holders, stopped);
			return;
		}
		this.#revision = BigInt(revision);
		this.#set(state, named, holders, stopped);
	}

	#observe(): void {
		if (this.#disposed) return;
		const requestId = createWorkbenchRequestId();
		let request: Uint8Array;
		try {
			request = encodeWorkbenchRequest(
				parseWorkbenchRequest({
					kind: 'workbench.terminal-runtime',
					protocolVersion: WORKBENCH_PROTOCOL_VERSION,
					requestId,
					sessionId: this.#sessionId,
				}),
			);
		} catch {
			return;
		}
		this.#revision = null;
		try {
			const observation = this.#connection.subscribe('state', request, {
				onClosed: () => {
					if (this.#observation !== observation) return;
					this.#observation = null;
					this.#set('serving', NO_MACHINES, NO_HOLDERS, NO_STOPS);
					this.#reopen = setTimeout(() => {
						this.#reopen = null;
						this.#observe();
					}, REOPEN_MILLISECONDS);
				},
				onFrame: (_kind, record) => {
					if (this.#observation === observation) this.#adopt(record, requestId);
				},
				// Every frame is the whole state, so a gap loses nothing.
				onGap: () => undefined,
			});
			this.#observation = observation;
		} catch {
			// The connection has ended, which its Workbench session reports.
		}
	}
}
