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
import { notifyEachListener } from '../contained-client-fault';
import { createWorkbenchRequestId } from './createWorkbenchRequestId';

interface ServerPagesConfirmingLeaveOptions {
	readonly connection: Pick<ServerConnection, 'subscribe'>;
	readonly sessionId: string;
}

type Listener = (contentIds: ReadonlySet<string>) => void;

/**
 * The pages the Session knows ask before they are left, as its page registry marks them, read over
 * a State stream that this window holds only while something watches them: a close or a move that
 * a page refused needs them for its question, and nothing else does. Every frame is a whole
 * registry, so a later revision replaces the one read and a gap loses nothing.
 */
export class ServerPagesConfirmingLeave {
	readonly #connection: ServerPagesConfirmingLeaveOptions['connection'];
	readonly #listeners = new Set<Listener>();
	readonly #sessionId: string;
	#disposed = false;
	#known: ReadonlySet<string> | null = null;
	#observation: ServerSubscription | null = null;
	#revision = 0n;

	constructor({ connection, sessionId }: ServerPagesConfirmingLeaveOptions) {
		this.#connection = connection;
		this.#sessionId = sessionId;
	}

	/**
	 * Calls `listener` with the pages known to ask once the registry is read, at once when it already
	 * is, and again as that changes, until the returned stop.
	 */
	watch = (listener: Listener): (() => void) => {
		if (this.#disposed) return () => undefined;
		this.#listeners.add(listener);
		if (this.#observation === null) this.#observe();
		else if (this.#known !== null) listener(this.#known);
		return () => {
			if (this.#listeners.delete(listener) && this.#listeners.size === 0) this.#close();
		};
	};

	dispose(): void {
		this.#disposed = true;
		this.#listeners.clear();
		this.#close();
	}

	#close(): void {
		const observation = this.#observation;
		this.#forget();
		observation?.close();
	}

	/** The stream is gone, so the next watch reads the registry anew. */
	#forget(): void {
		this.#observation = null;
		this.#known = null;
		this.#revision = 0n;
	}

	#adopt(record: Uint8Array, requestId: string): void {
		let response: WorkbenchResponse;
		try {
			response = decodeWorkbenchResponse(record);
		} catch {
			return;
		}
		if (
			response.kind !== 'workbench.pages.result' ||
			response.requestId !== requestId ||
			response.outcome.kind !== 'current'
		) {
			return;
		}
		const { registry } = response.outcome;
		const revision = BigInt(registry.revision);
		if (revision <= this.#revision) return;
		this.#revision = revision;
		const known = new Set(
			registry.pages.flatMap(({ confirmsLeaving, contentId }) =>
				confirmsLeaving ? [contentId] : [],
			),
		);
		this.#known = known;
		notifyEachListener(this.#listeners, 'source-listener', (listener) => listener(known));
	}

	#observe(): void {
		const requestId = createWorkbenchRequestId();
		let request: Uint8Array;
		try {
			request = encodeWorkbenchRequest(
				parseWorkbenchRequest({
					kind: 'workbench.pages',
					protocolVersion: WORKBENCH_PROTOCOL_VERSION,
					requestId,
					sessionId: this.#sessionId,
				}),
			);
		} catch {
			return;
		}
		try {
			const observation = this.#connection.subscribe('state', request, {
				onClosed: () => {
					if (this.#observation === observation) this.#forget();
				},
				onFrame: (_kind, record) => {
					if (this.#observation === observation) this.#adopt(record, requestId);
				},
				onGap: () => undefined,
			});
			this.#observation = observation;
		} catch {
			// The connection has ended, which its Workbench session reports.
		}
	}
}
