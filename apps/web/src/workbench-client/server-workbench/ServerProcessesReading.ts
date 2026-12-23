import {
	WORKBENCH_PROTOCOL_VERSION,
	parseWorkbenchRequest,
	type WorkbenchResponse,
} from '@orchbee/workbench-client-protocol';

import type { WorkbenchPortsReport, WorkbenchProcessesReport } from '../../workbench';
import {
	decodeWorkbenchResponse,
	encodeWorkbenchRequest,
	type ServerConnection,
	type ServerSubscription,
} from '../server-connection';
import { createWorkbenchRequestId } from './createWorkbenchRequestId';

/** A stream the Server closed opens again after this long. */
const REOPEN_MILLISECONDS = 2000;
/** How long the stream outlives its last reader, so that a page that moves keeps what it shows. */
const LINGER_MILLISECONDS = 1000;

/** The report of each category the Session lists. */
export interface ServerProcessesReports {
	readonly ports: WorkbenchPortsReport;
	readonly processes: WorkbenchProcessesReport;
}

interface ServerProcessesReadingOptions<View extends keyof ServerProcessesReports> {
	readonly connection: Pick<ServerConnection, 'subscribe'>;
	readonly sessionId: string;
	/** The report as this reading's own, or null for the other category's. */
	readonly take: (
		report: ServerProcessesReports[keyof ServerProcessesReports],
	) => ServerProcessesReports[View] | null;
	readonly view: View;
}

interface Reader {
	readonly listener: () => void;
	readonly others: boolean;
}

/**
 * One category of what runs in the Session's terminals, over one `workbench.processes` State stream
 * that is open only while somebody reads it, since the Session reads its machines only then. A reader
 * that also wants the other holders of a port has the stream opened again with them; what was read
 * stays until the new stream answers, and while a stream the Session closed opens again.
 */
export class ServerProcessesReading<View extends keyof ServerProcessesReports> {
	readonly #options: ServerProcessesReadingOptions<View>;
	readonly #readers = new Set<Reader>();
	#disposed = false;
	/** The open stream, and whether it reads the other holders too. */
	#observation: { readonly others: boolean; readonly stream: ServerSubscription } | null = null;
	#report: ServerProcessesReports[View] | null = null;
	#timer: ReturnType<typeof setTimeout> | null = null;

	constructor(options: ServerProcessesReadingOptions<View>) {
		this.#options = options;
	}

	getSnapshot = (): ServerProcessesReports[View] | null => this.#report;

	/** Reads until the returned call. */
	read(listener: () => void, others: boolean): () => void {
		const reader = { listener, others };
		this.#readers.add(reader);
		this.#follow();
		return () => {
			if (!this.#readers.delete(reader) || this.#disposed) return;
			if (this.#readers.size > 0) this.#follow();
			else this.#after(LINGER_MILLISECONDS, () => this.#close());
		};
	}

	/** Opens a stream the Session closed again at once, as when it serves its terminals again. */
	reopenClosed(): void {
		if (this.#readers.size > 0 && this.#observation === null) this.#follow();
	}

	dispose(): void {
		this.#disposed = true;
		this.#close();
		this.#readers.clear();
	}

	#after(milliseconds: number, run: () => void): void {
		if (this.#timer !== null) clearTimeout(this.#timer);
		this.#timer = setTimeout(() => {
			this.#timer = null;
			run();
		}, milliseconds);
	}

	/** Ends the reading; what it read would be old by the time somebody reads again. */
	#close(): void {
		if (this.#timer !== null) clearTimeout(this.#timer);
		this.#timer = null;
		const observation = this.#observation;
		this.#observation = null;
		this.#report = null;
		observation?.stream.close();
	}

	/** Has a stream open that reads what the readers want. */
	#follow(): void {
		if (this.#disposed) return;
		if (this.#timer !== null) clearTimeout(this.#timer);
		this.#timer = null;
		const others = [...this.#readers].some((reader) => reader.others);
		const before = this.#observation;
		if (before?.others === others) return;
		const { connection, sessionId, view } = this.#options;
		const requestId = createWorkbenchRequestId();
		try {
			const stream = connection.subscribe(
				'state',
				encodeWorkbenchRequest(
					parseWorkbenchRequest({
						action: { kind: 'watch', others, view },
						kind: 'workbench.processes',
						protocolVersion: WORKBENCH_PROTOCOL_VERSION,
						requestId,
						sessionId,
					}),
				),
				{
					onClosed: () => {
						if (this.#observation?.stream !== stream) return;
						this.#observation = null;
						this.#after(REOPEN_MILLISECONDS, () => this.reopenClosed());
					},
					onFrame: (_kind, record) => {
						if (this.#observation?.stream === stream) this.#adopt(record, requestId);
					},
					// Every frame is a whole reading, so a gap loses nothing.
					onGap: () => undefined,
				},
			);
			this.#observation = { others, stream };
		} catch {
			// The connection has ended, which its Workbench session reports.
			this.#observation = null;
		}
		before?.stream.close();
	}

	#adopt(record: Uint8Array, requestId: string): void {
		let response: WorkbenchResponse;
		try {
			response = decodeWorkbenchResponse(record);
		} catch {
			return;
		}
		if (response.kind !== 'workbench.processes.result' || response.requestId !== requestId) return;
		if (response.outcome.kind !== 'current') return;
		const report = this.#options.take(response.outcome.report);
		if (report === null) return;
		this.#report = report;
		for (const { listener } of this.#readers) listener();
	}
}
